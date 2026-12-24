import dotenv from "dotenv";
dotenv.config({path:process.env.ENV_FILE??"../../.env"});
dotenv.config();
import cors from "cors";
import cookieParser from "cookie-parser";
import express, {type NextFunction,type Request,type Response} from "express";
import helmet from "helmet";
import bcrypt from "bcryptjs";
import {createHash,randomBytes} from "node:crypto";
import {createServer} from "node:http";
import {PrismaClient} from "@prisma/client";
import {Server} from "socket.io";

const app=express(),server=createServer(app),port=Number(process.env.PORT??4000);
const prisma=new PrismaClient();
const origins=(process.env.WEB_ORIGIN??"http://localhost:5173").split(",").map(x=>x.trim());
const COOKIE="civitas_session",SESSION_DAYS=7;
app.disable("x-powered-by");app.use(helmet());app.use(cors({origin:origins,credentials:true}));app.use(express.json({limit:"1mb"}));app.use(cookieParser());
const hash=(value:string)=>createHash("sha256").update(value).digest("hex");
const publicUser=(u:any)=>({id:u.id,email:u.email,displayName:u.displayName,avatarUrl:u.avatarUrl,bio:u.bio,city:u.city,interests:u.interests,createdAt:u.createdAt});
type AuthedRequest=Request&{user?:any};
async function auth(req:AuthedRequest,res:Response,next:NextFunction){try{const authorization=req.headers.authorization;const bearer=authorization?.startsWith("Bearer ")?authorization.slice(7):undefined;const token=bearer||req.cookies?.[COOKIE];if(!token)return res.status(401).json({error:"Authentication required."});const session=await prisma.session.findUnique({where:{tokenHash:hash(token)},include:{user:true}});if(!session||session.expiresAt<new Date()){if(session)await prisma.session.delete({where:{id:session.id}});res.clearCookie(COOKIE);return res.status(401).json({error:"Session expired. Please sign in again."});}req.user=session.user;next();}catch{return res.status(500).json({error:"Unable to verify session."});}}
function setSession(res:Response,token:string){const sameSite=(process.env.COOKIE_SAME_SITE??"lax") as "lax"|"strict"|"none";res.cookie(COOKIE,token,{httpOnly:true,secure:process.env.NODE_ENV==="production"||sameSite==="none",sameSite,path:"/",maxAge:SESSION_DAYS*24*60*60*1000});}
async function issueSession(userId:string,res:Response){const token=randomBytes(32).toString("hex");await prisma.session.create({data:{tokenHash:hash(token),userId,expiresAt:new Date(Date.now()+SESSION_DAYS*86400000)}});setSession(res,token);return token;}
app.get("/api/health",(_req,res)=>res.json({status:"ok",service:"civitas-api",timestamp:new Date().toISOString()}));
app.get("/api/v1",(_req,res)=>res.json({name:"CIVITAS API",version:"v1",status:"ready"}));

app.post("/api/v1/auth/signup",async(req,res)=>{try{const {displayName,email,password,city}=req.body??{};if(typeof displayName!=="string"||displayName.trim().length<2||displayName.trim().length>60)return res.status(400).json({error:"Name must be between 2 and 60 characters."});if(typeof email!=="string"||!/^\S+@\S+\.\S+$/.test(email)||email.length>254)return res.status(400).json({error:"Enter a valid email address."});if(typeof password!=="string"||password.length<8||password.length>72)return res.status(400).json({error:"Password must be at least 8 characters."});const normalized=email.trim().toLowerCase();if(await prisma.user.findUnique({where:{email:normalized}}))return res.status(409).json({error:"An account with this email already exists."});const user=await prisma.user.create({data:{displayName:displayName.trim(),email:normalized,passwordHash:await bcrypt.hash(password,12),city:typeof city==="string"?city.trim().slice(0,80):null}});const accessToken=await issueSession(user.id,res);const payload:any={user:publicUser(user)};if(req.header("x-client-platform")==="native")payload.accessToken=accessToken;return res.status(201).json(payload);}catch(e){console.error(e);return res.status(500).json({error:"Unable to create account. Check database configuration."});}});
app.post("/api/v1/auth/login",async(req,res)=>{try{const {email,password}=req.body??{};if(typeof email!=="string"||typeof password!=="string")return res.status(400).json({error:"Email and password are required."});const user=await prisma.user.findUnique({where:{email:email.trim().toLowerCase()}});if(!user||!await bcrypt.compare(password,user.passwordHash))return res.status(401).json({error:"Email or password is incorrect."});const accessToken=await issueSession(user.id,res);const payload:any={user:publicUser(user)};if(req.header("x-client-platform")==="native")payload.accessToken=accessToken;return res.json(payload);}catch(e){console.error(e);return res.status(500).json({error:"Unable to sign in."});}});
app.post("/api/v1/auth/logout",async(req,res)=>{const authorization=req.headers.authorization;const bearer=authorization?.startsWith("Bearer ")?authorization.slice(7):undefined;const token=bearer||req.cookies?.[COOKIE];if(token)await prisma.session.deleteMany({where:{tokenHash:hash(token)}});res.clearCookie(COOKIE,{httpOnly:true,secure:process.env.NODE_ENV==="production"||process.env.COOKIE_SAME_SITE==="none",sameSite:(process.env.COOKIE_SAME_SITE??"lax") as "lax"|"strict"|"none",path:"/"});res.json({ok:true});});
app.get("/api/v1/auth/me",auth,async(req:AuthedRequest,res)=>res.json({user:publicUser(req.user)}));
app.get("/api/v1/profile",auth,async(req:AuthedRequest,res)=>res.json({profile:publicUser(req.user)}));
app.patch("/api/v1/profile",auth,async(req:AuthedRequest,res)=>{const {displayName,bio,city,interests}=req.body??{};const data:any={};if(displayName!==undefined){if(typeof displayName!=="string"||displayName.trim().length<2||displayName.trim().length>60)return res.status(400).json({error:"Name must be between 2 and 60 characters."});data.displayName=displayName.trim();}if(bio!==undefined){if(typeof bio!=="string"||bio.length>280)return res.status(400).json({error:"Bio must be 280 characters or fewer."});data.bio=bio.trim();}if(city!==undefined){if(typeof city!=="string"||city.length>80)return res.status(400).json({error:"City must be 80 characters or fewer."});data.city=city.trim();}if(interests!==undefined){if(!Array.isArray(interests)||interests.length>12||interests.some((v:any)=>typeof v!=="string"||v.length>32))return res.status(400).json({error:"Choose up to 12 valid interests."});data.interests=[...new Set(interests)];}const user=await prisma.user.update({where:{id:req.user.id},data});res.json({profile:publicUser(user)});});
app.get("/api/v1/feed",auth,async(_req,res)=>{const posts=await prisma.post.findMany({where:{visibility:"public"},orderBy:{createdAt:"desc"},take:40,include:{author:{select:{id:true,displayName:true,avatarUrl:true,city:true}},community:{select:{id:true,name:true,slug:true}}}});res.json({items:posts});});

const cleanText = (value: unknown, max: number) => typeof value === "string" ? value.trim().slice(0, max) : "";
const slugFor = (value: string) => value.toLowerCase().trim().replace(/[^a-z0-9]+/g, "-").replace(/^-|-$/g, "").slice(0, 48);

app.post("/api/v1/posts", auth, async (req: AuthedRequest, res) => {
  const body = cleanText(req.body?.body, 3000);
  const communityId = typeof req.body?.communityId === "string" ? req.body.communityId : null;
  if (body.length < 2) return res.status(400).json({ error: "Write at least 2 characters." });
  if (communityId) {
    const member = await prisma.communityMember.findUnique({ where: { userId_communityId: { userId: req.user.id, communityId } } });
    if (!member) return res.status(403).json({ error: "Join this community before posting." });
  }
  const post = await prisma.post.create({ data: { body, authorId: req.user.id, communityId, visibility: "public" },
    include: { author: { select: { id: true, displayName: true, avatarUrl: true, city: true } }, community: { select: { id: true, name: true, slug: true } } } });
  res.status(201).json({ post });
});

app.get("/api/v1/communities", auth, async (req: AuthedRequest, res) => {
  const city = cleanText(req.query.city, 80);
  const items = await prisma.community.findMany({
    where: city ? { OR: [{ city: { equals: city, mode: "insensitive" } }, { city: null }] } : {},
    orderBy: { createdAt: "desc" }, take: 60,
    include: { _count: { select: { members: true, posts: true } }, members: { where: { userId: req.user.id }, select: { id: true, role: true } } }
  });
  res.json({ items: items.map(({ members, ...item }) => ({ ...item, memberCount: item._count.members, postCount: item._count.posts, isMember: members.length > 0, memberRole: members[0]?.role ?? null })) });
});
app.post("/api/v1/communities", auth, async (req: AuthedRequest, res) => {
  const name = cleanText(req.body?.name, 70);
  const description = cleanText(req.body?.description, 500);
  const city = cleanText(req.body?.city, 80) || req.user.city || null;
  if (name.length < 3) return res.status(400).json({ error: "Community name must be at least 3 characters." });
  const base = slugFor(name) || "community";
  let slug = base;
  for (let suffix = 1; await prisma.community.findUnique({ where: { slug } }); suffix++) slug = `${base}-${suffix}`;
  const community = await prisma.community.create({ data: { name, slug, description, city, members: { create: { userId: req.user.id, role: "admin" } } } });
  res.status(201).json({ community });
});
app.post("/api/v1/communities/:id/join", auth, async (req: AuthedRequest, res) => {
  const community = await prisma.community.findUnique({ where: { id: String(req.params.id) } });
  if (!community) return res.status(404).json({ error: "Community not found." });
  await prisma.communityMember.upsert({ where: { userId_communityId: { userId: req.user.id, communityId: community.id } }, create: { userId: req.user.id, communityId: community.id }, update: {} });
  res.json({ ok: true });
});
app.delete("/api/v1/communities/:id/join", auth, async (req: AuthedRequest, res) => {
  await prisma.communityMember.deleteMany({ where: { userId: req.user.id, communityId: String(req.params.id), role: { not: "admin" } } });
  res.json({ ok: true });
});

app.get("/api/v1/map/search", auth, async (req, res) => {
  const query = cleanText(req.query.q, 120);
  if (query.length < 2) return res.status(400).json({ error: "Enter at least 2 characters to search." });
  try {
    const url = new URL("https://nominatim.openstreetmap.org/search");
    url.searchParams.set("q", query);
    url.searchParams.set("format", "jsonv2");
    url.searchParams.set("addressdetails", "1");
    url.searchParams.set("limit", "8");
    url.searchParams.set("countrycodes", "in");
    const response = await fetch(url, { headers: { "User-Agent": "CIVITAS/0.1 (community city discovery)" } });
    if (!response.ok) return res.status(502).json({ error: "OpenStreetMap search could not complete the request." });
    const data: any[] = await response.json();
    res.json({ features: data.map((item) => ({
      id: String(item.place_id),
      name: String(item.name || item.display_name.split(",")[0]),
      placeName: String(item.display_name),
      center: [Number(item.lon), Number(item.lat)],
      category: item.type ?? null
    })) });
  } catch { res.status(502).json({ error: "Unable to reach the place search service." }); }
});



const distanceMeters=(aLat:number,aLng:number,bLat:number,bLng:number)=>{
  const rad=(n:number)=>n*Math.PI/180, dLat=rad(bLat-aLat),dLng=rad(bLng-aLng);
  const x=Math.sin(dLat/2)**2+Math.cos(rad(aLat))*Math.cos(rad(bLat))*Math.sin(dLng/2)**2;
  return 6371000*2*Math.atan2(Math.sqrt(x),Math.sqrt(1-x));
};
const meetupInclude={participants:{include:{user:{select:{id:true,displayName:true,avatarUrl:true}}}},creator:{select:{id:true,displayName:true}}};
const meetupView=(m:any,viewerId:string)=>({
  id:m.id,code:m.code,title:m.title,destination:{name:m.destinationName,latitude:m.destinationLat,longitude:m.destinationLng},
  creator:m.creator,expiresAt:m.expiresAt,createdAt:m.createdAt,
  participants:m.participants.map((p:any)=>({id:p.id,userId:p.userId,displayName:p.user.displayName,avatarUrl:p.user.avatarUrl,
    status:p.status,etaAt:p.etaAt,sharing:p.sharing,latitude:p.sharing?p.latitude:null,longitude:p.sharing?p.longitude:null,
    accuracy:p.sharing?p.accuracy:null,locationUpdatedAt:p.sharing?p.locationUpdatedAt:null,arrivedAt:p.arrivedAt}))
});
async function meetupMember(meetupId:string,userId:string){
  const member=await prisma.meetupParticipant.findUnique({where:{meetupId_userId:{meetupId,userId}},include:{meetup:{select:{expiresAt:true}}}});
  return member&&member.meetup.expiresAt>new Date()?member:null;
}
app.post("/api/v1/meetups",auth,async(req:AuthedRequest,res)=>{
  const title=cleanText(req.body?.title,100),destinationName=cleanText(req.body?.destinationName,180);
  const lat=Number(req.body?.latitude),lng=Number(req.body?.longitude);
  const hours=Math.min(24,Math.max(1,Number(req.body?.durationHours)||4));
  if(title.length<3||destinationName.length<2||!Number.isFinite(lat)||!Number.isFinite(lng)||Math.abs(lat)>90||Math.abs(lng)>180)
    return res.status(400).json({error:"Enter a meetup title and a valid destination."});
  const code=randomBytes(4).toString("hex").toUpperCase();
  const meetup=await prisma.meetup.create({data:{code,title,destinationName,destinationLat:lat,destinationLng:lng,creatorId:req.user.id,expiresAt:new Date(Date.now()+hours*3600000),participants:{create:{userId:req.user.id}}},include:meetupInclude});
  res.status(201).json({meetup:meetupView(meetup,req.user.id)});
});
app.get("/api/v1/meetups",auth,async(req:AuthedRequest,res)=>{
  const memberships=await prisma.meetupParticipant.findMany({where:{userId:req.user.id,meetup:{is:{expiresAt:{gt:new Date()}}}},include:{meetup:{include:meetupInclude}},orderBy:{joinedAt:"desc"}});
  res.json({items:memberships.map((p:any)=>meetupView(p.meetup,req.user.id))});
});
app.post("/api/v1/meetups/join",auth,async(req:AuthedRequest,res)=>{
  const code=cleanText(req.body?.code,12).toUpperCase();
  const meetup=await prisma.meetup.findUnique({where:{code},include:meetupInclude});
  if(!meetup||meetup.expiresAt<=new Date())return res.status(404).json({error:"Invite code is invalid or this meetup has expired."});
  await prisma.meetupParticipant.upsert({where:{meetupId_userId:{meetupId:meetup.id,userId:req.user.id}},create:{meetupId:meetup.id,userId:req.user.id},update:{status:"joined"}});
  const updated=await prisma.meetup.findUnique({where:{id:meetup.id},include:meetupInclude});
  res.json({meetup:meetupView(updated,req.user.id)});
});
app.get("/api/v1/meetups/:id",auth,async(req:AuthedRequest,res)=>{
  const id=String(req.params.id),member=await meetupMember(id,req.user.id);
  if(!member)return res.status(403).json({error:"Only meetup participants can view this meetup."});
  const meetup=await prisma.meetup.findUnique({where:{id},include:meetupInclude});
  if(!meetup||meetup.expiresAt<=new Date())return res.status(404).json({error:"Meetup not found or expired."});
  res.json({meetup:meetupView(meetup,req.user.id)});
});
app.patch("/api/v1/meetups/:id/location",auth,async(req:AuthedRequest,res)=>{
  const id=String(req.params.id),member=await meetupMember(id,req.user.id);
  if(!member)return res.status(403).json({error:"Join this meetup before sharing your location."});
  const sharing=req.body?.sharing===true;
  if(!sharing){await prisma.meetupParticipant.update({where:{meetupId_userId:{meetupId:id,userId:req.user.id}},data:{sharing:false,latitude:null,longitude:null,accuracy:null,locationUpdatedAt:null}});return res.json({sharing:false});}
  const latitude=Number(req.body?.latitude),longitude=Number(req.body?.longitude),accuracy=Number(req.body?.accuracy);
  if(!Number.isFinite(latitude)||!Number.isFinite(longitude)||Math.abs(latitude)>90||Math.abs(longitude)>180)return res.status(400).json({error:"A valid GPS position is required."});
  await prisma.meetupParticipant.update({where:{meetupId_userId:{meetupId:id,userId:req.user.id}},data:{sharing:true,latitude,longitude,accuracy:Number.isFinite(accuracy)?Math.max(0,accuracy):null,locationUpdatedAt:new Date()}});
  res.json({sharing:true,updatedAt:new Date().toISOString()});
});
app.get("/api/v1/meetups/:id/radar",auth,async(req:AuthedRequest,res)=>{
  const id=String(req.params.id),member=await meetupMember(id,req.user.id);
  if(!member)return res.status(403).json({error:"Only meetup participants can view the radar."});
  const radius=Math.min(5000,Math.max(100,Number(req.query.radius)||1000));
  const originLat=Number(req.query.latitude),originLng=Number(req.query.longitude);
  if(!Number.isFinite(originLat)||!Number.isFinite(originLng))return res.status(400).json({error:"Your location is required to calculate nearby distances."});
  const people=await prisma.meetupParticipant.findMany({where:{meetupId:id,userId:{not:req.user.id},sharing:true,latitude:{not:null},longitude:{not:null},locationUpdatedAt:{gte:new Date(Date.now()-90000)}},include:{user:{select:{id:true,displayName:true,avatarUrl:true}}}});
  const nearby=people.map((p:any)=>({...p.user,latitude:p.latitude,longitude:p.longitude,accuracy:p.accuracy,locationUpdatedAt:p.locationUpdatedAt,distanceMeters:Math.round(distanceMeters(originLat,originLng,Number(p.latitude),Number(p.longitude)))})).filter((p:any)=>p.distanceMeters<=radius).sort((a:any,b:any)=>a.distanceMeters-b.distanceMeters);
  res.json({radius,nearby,nearbyCount:nearby.length,sharingCount:people.length});
});
app.patch("/api/v1/meetups/:id/eta",auth,async(req:AuthedRequest,res)=>{
  const id=String(req.params.id),member=await meetupMember(id,req.user.id);
  if(!member)return res.status(403).json({error:"Only active meetup participants can update ETA."});
  const minutes=Number(req.body?.minutes);
  if(!Number.isFinite(minutes)||minutes<1||minutes>720)return res.status(400).json({error:"ETA must be between 1 and 720 minutes."});
  const etaAt=new Date(Date.now()+minutes*60000);
  await prisma.meetupParticipant.update({where:{meetupId_userId:{meetupId:id,userId:req.user.id}},data:{etaAt,status:"en_route",arrivedAt:null}});
  res.json({etaAt});
});
app.post("/api/v1/meetups/:id/arrive",auth,async(req:AuthedRequest,res)=>{
  const id=String(req.params.id),member=await meetupMember(id,req.user.id);
  if(!member)return res.status(403).json({error:"Only meetup participants can check in."});
  const participant=await prisma.meetupParticipant.update({where:{meetupId_userId:{meetupId:id,userId:req.user.id}},data:{status:"arrived",arrivedAt:new Date()}});
  res.json({status:participant.status,arrivedAt:participant.arrivedAt});
});
app.post("/api/v1/meetups/:id/alerts",auth,async(req:AuthedRequest,res)=>{
  const id=String(req.params.id),member=await meetupMember(id,req.user.id);
  if(!member)return res.status(403).json({error:"Only meetup participants can send safety alerts."});
  const type=req.body?.type==="sos"?"sos":"checkin";
  const message=cleanText(req.body?.message,500)||null;
  const alert=await prisma.safetyAlert.create({data:{meetupId:id,userId:req.user.id,type,message}});
  res.status(201).json({alert:{id:alert.id,type:alert.type,message:alert.message,status:alert.status,createdAt:alert.createdAt}});
});
app.get("/api/v1/meetups/:id/alerts",auth,async(req:AuthedRequest,res)=>{
  const id=String(req.params.id);
  if(!await meetupMember(id,req.user.id))return res.status(403).json({error:"Only meetup participants can view safety alerts."});
  const alerts=await prisma.safetyAlert.findMany({where:{meetupId:id},include:{user:{select:{id:true,displayName:true}}},orderBy:{createdAt:"desc"},take:30});
  res.json({items:alerts.map((a:any)=>({id:a.id,type:a.type,message:a.message,status:a.status,createdAt:a.createdAt,resolvedAt:a.resolvedAt,user:a.user}))});
});
app.patch("/api/v1/meetups/:id/alerts/:alertId/resolve",auth,async(req:AuthedRequest,res)=>{
  const id=String(req.params.id),alertId=String(req.params.alertId);
  if(!await meetupMember(id,req.user.id))return res.status(403).json({error:"Only meetup participants can resolve alerts."});
  const alert=await prisma.safetyAlert.findFirst({where:{id:alertId,meetupId:id}});
  if(!alert)return res.status(404).json({error:"Alert not found."});
  const updated=await prisma.safetyAlert.update({where:{id:alertId},data:{status:"resolved",resolvedAt:new Date()}});
  res.json({id:updated.id,status:updated.status,resolvedAt:updated.resolvedAt});
});
app.get("/api/v1/meetups/:id/route",auth,async(req:AuthedRequest,res)=>{
  const id=String(req.params.id);
  if(!await meetupMember(id,req.user.id))return res.status(403).json({error:"Only meetup participants can request directions."});
  const lat=Number(req.query.latitude),lng=Number(req.query.longitude),profile=req.query.profile==="driving"?"driving":"foot";
  if(!Number.isFinite(lat)||!Number.isFinite(lng))return res.status(400).json({error:"Your current position is required."});
  const meetup=await prisma.meetup.findUnique({where:{id}});
  if(!meetup)return res.status(404).json({error:"Meetup not found."});
  try{
    const base=profile==="driving"?(process.env.ROUTING_DRIVING_URL||"https://routing.openstreetmap.de/routed-car/route/v1/driving"):(process.env.ROUTING_FOOT_URL||"https://routing.openstreetmap.de/routed-foot/route/v1/driving");
    const url=base+"/"+lng+","+lat+";"+meetup.destinationLng+","+meetup.destinationLat+"?overview=full&geometries=geojson&steps=true";
    const response=await fetch(url,{headers:{"User-Agent":"CIVITAS/0.1"}});
    if(!response.ok)return res.status(502).json({error:"Routing provider is temporarily unavailable."});
    const data:any=await response.json();
    if(data.code!=="Ok"||!data.routes?.[0])return res.status(404).json({error:"No route was found for this travel mode."});
    const route=data.routes[0];
    res.json({distanceMeters:route.distance,durationSeconds:route.duration,geometry:route.geometry,steps:route.legs.flatMap((l:any)=>l.steps.map((s:any)=>({instruction:s.maneuver?.type+" "+(s.name||"continue"),distanceMeters:s.distance,durationSeconds:s.duration})))});
  }catch{return res.status(502).json({error:"Unable to reach the routing provider."});}
});


app.post("/api/v1/meetups/:id/trip-link",auth,async(req:AuthedRequest,res)=>{
  const meetupId=String(req.params.id);
  if(!await meetupMember(meetupId,req.user.id))return res.status(403).json({error:"Only meetup participants can create a trip link."});
  const hours=Math.min(12,Math.max(1,Number(req.body?.hours)||2));
  const token=randomBytes(32).toString("hex");
  const link=await prisma.trustedTripLink.create({data:{tokenHash:hash(token),meetupId,userId:req.user.id,expiresAt:new Date(Date.now()+hours*3600000)}});
  res.status(201).json({url:((process.env.WEB_PUBLIC_URL||origins[0]||"http://localhost:5173").replace(/\/$/,""))+"/?trip="+token,expiresAt:link.expiresAt});
});
app.delete("/api/v1/meetups/:id/trip-link",auth,async(req:AuthedRequest,res)=>{
  const meetupId=String(req.params.id);
  await prisma.trustedTripLink.updateMany({where:{meetupId,userId:req.user.id,revokedAt:null},data:{revokedAt:new Date()}});
  res.json({ok:true});
});
app.get("/api/v1/trip-share/:token",async(req,res)=>{
  const token=String(req.params.token);
  if(token.length!==64)return res.status(404).json({error:"Trip link is invalid."});
  const link=await prisma.trustedTripLink.findUnique({where:{tokenHash:hash(token)},include:{meetup:{select:{title:true,destinationName:true,destinationLat:true,destinationLng:true}},user:{select:{displayName:true}},}});
  if(!link||link.revokedAt||link.expiresAt<=new Date())return res.status(410).json({error:"This trip link has expired or been revoked."});
  const participant=await meetupMember(link.meetupId,link.userId);
  const location=participant?.sharing&&participant.locationUpdatedAt&&Date.now()-participant.locationUpdatedAt.getTime()<90000?{latitude:participant.latitude,longitude:participant.longitude,accuracy:participant.accuracy,updatedAt:participant.locationUpdatedAt}:null;
  res.setHeader("Cache-Control","no-store");
  res.json({trip:{title:link.meetup.title,traveller:link.user.displayName,destination:{name:link.meetup.destinationName,latitude:link.meetup.destinationLat,longitude:link.meetup.destinationLng},liveLocation:location},expiresAt:link.expiresAt});
});


app.get("/api/v1/events", auth, async (req: AuthedRequest, res) => {
  const city = cleanText(req.query.city, 80);
  const events = await prisma.event.findMany({
    where: { startsAt: { gte: new Date() }, ...(city ? { OR: [{ city: { equals: city, mode: "insensitive" as const } }, { city: null }] } : {}) },
    orderBy: { startsAt: "asc" }, take: 60,
    include: { creator: { select: { id: true, displayName: true, city: true } }, _count: { select: { attendees: true } }, attendees: { where: { userId: req.user.id }, select: { status: true } } }
  });
  res.json({ items: events.map(({ attendees, _count, ...event }: any) => ({ ...event, attendeeCount: _count.attendees, myStatus: attendees[0]?.status ?? null })) });
});
app.post("/api/v1/events", auth, async (req: AuthedRequest, res) => {
  const title = cleanText(req.body?.title, 120), description = cleanText(req.body?.description, 2000) || null;
  const locationName = cleanText(req.body?.locationName, 180), city = cleanText(req.body?.city, 80) || req.user.city || null;
  const startsAt = new Date(req.body?.startsAt), endsAt = req.body?.endsAt ? new Date(req.body.endsAt) : null;
  if (title.length < 3 || locationName.length < 2) return res.status(400).json({ error: "Add an event title and location." });
  if (!Number.isFinite(startsAt.getTime()) || startsAt <= new Date()) return res.status(400).json({ error: "Choose a valid future start date and time." });
  if (endsAt && (!Number.isFinite(endsAt.getTime()) || endsAt <= startsAt)) return res.status(400).json({ error: "Event end time must be after its start time." });
  const event = await prisma.event.create({ data: { title, description, locationName, city, startsAt, endsAt, creatorId: req.user.id }, include: { creator: { select: { id: true, displayName: true, city: true } }, _count: { select: { attendees: true } } } });
  res.status(201).json({ event: { ...event, attendeeCount: event._count.attendees, myStatus: null } });
});
app.post("/api/v1/events/:id/rsvp", auth, async (req: AuthedRequest, res) => {
  const eventId = String(req.params.id), event = await prisma.event.findUnique({ where: { id: eventId } });
  if (!event || event.startsAt <= new Date()) return res.status(404).json({ error: "Upcoming event not found." });
  const status = req.body?.status === "interested" ? "interested" : "going";
  const attendee = await prisma.eventAttendee.upsert({ where: { eventId_userId: { eventId, userId: req.user.id } }, create: { eventId, userId: req.user.id, status }, update: { status } });
  res.json({ status: attendee.status });
});
app.delete("/api/v1/events/:id/rsvp", auth, async (req: AuthedRequest, res) => {
  await prisma.eventAttendee.deleteMany({ where: { eventId: String(req.params.id), userId: req.user.id } });
  res.json({ ok: true });
});
app.get("/api/v1/saved", auth, async (req: AuthedRequest, res) => {
  const [posts, events] = await Promise.all([
    prisma.savedPost.findMany({ where: { userId: req.user.id, post: { visibility: "public" } }, orderBy: { createdAt: "desc" }, include: { post: { include: { author: { select: { id: true, displayName: true, city: true } }, community: { select: { name: true } } } } } }),
    prisma.savedEvent.findMany({ where: { userId: req.user.id }, orderBy: { createdAt: "desc" }, include: { event: { include: { creator: { select: { id: true, displayName: true, city: true } }, _count: { select: { attendees: true } } } } } })
  ]);
  const items = [...posts.map((x: any) => ({ id: x.id, type: "post", createdAt: x.createdAt, item: x.post })), ...events.map((x: any) => ({ id: x.id, type: "event", createdAt: x.createdAt, item: { ...x.event, attendeeCount: x.event._count.attendees } }))].sort((a: any,b: any)=>new Date(b.createdAt).getTime()-new Date(a.createdAt).getTime());
  res.json({ items });
});
app.post("/api/v1/saved", auth, async (req: AuthedRequest, res) => {
  const type = req.body?.type, itemId = cleanText(req.body?.itemId, 80);
  if (!itemId || (type !== "post" && type !== "event")) return res.status(400).json({ error: "Choose a valid post or event to save." });
  if (type === "post") {
    const post = await prisma.post.findFirst({ where: { id: itemId, visibility: "public" } });
    if (!post) return res.status(404).json({ error: "Public post not found." });
    await prisma.savedPost.upsert({ where: { userId_postId: { userId: req.user.id, postId: itemId } }, create: { userId: req.user.id, postId: itemId }, update: {} });
  } else {
    const event = await prisma.event.findUnique({ where: { id: itemId } });
    if (!event) return res.status(404).json({ error: "Event not found." });
    await prisma.savedEvent.upsert({ where: { userId_eventId: { userId: req.user.id, eventId: itemId } }, create: { userId: req.user.id, eventId: itemId }, update: {} });
  }
  res.status(201).json({ ok: true });
});
app.delete("/api/v1/saved/:type/:itemId", auth, async (req: AuthedRequest, res) => {
  const type = String(req.params.type), itemId = String(req.params.itemId);
  if (type === "post") await prisma.savedPost.deleteMany({ where: { userId: req.user.id, postId: itemId } });
  else if (type === "event") await prisma.savedEvent.deleteMany({ where: { userId: req.user.id, eventId: itemId } });
  else return res.status(400).json({ error: "Unknown saved item type." });
  res.json({ ok: true });
});
app.get("/api/v1/people", auth, async (req: AuthedRequest, res) => {
  const q = cleanText(req.query.q, 80);
  if (q.length < 2) return res.json({ items: [] });
  const items = await prisma.user.findMany({ where: { id: { not: req.user.id }, OR: [{ displayName: { contains: q, mode: "insensitive" } }, { city: { contains: q, mode: "insensitive" } }] }, select: { id: true, displayName: true, city: true, avatarUrl: true }, orderBy: { displayName: "asc" }, take: 20 });
  res.json({ items });
});
app.get("/api/v1/conversations", auth, async (req: AuthedRequest, res) => {
  const conversations = await prisma.conversation.findMany({ where: { members: { some: { userId: req.user.id } } }, include: { members: { include: { user: { select: { id: true, displayName: true, city: true, avatarUrl: true } } } }, messages: { orderBy: { createdAt: "desc" }, take: 1 } }, orderBy: { updatedAt: "desc" }, take: 50 });
  res.json({ items: conversations.map((c: any) => ({ id: c.id, otherUser: c.members.find((m: any) => m.userId !== req.user.id)?.user ?? null, lastMessage: c.messages[0] ?? null, updatedAt: c.updatedAt })) });
});
app.post("/api/v1/conversations", auth, async (req: AuthedRequest, res) => {
  const recipientId = cleanText(req.body?.recipientId, 80);
  if (!recipientId || recipientId === req.user.id) return res.status(400).json({ error: "Choose another CIVITAS member." });
  const recipient = await prisma.user.findUnique({ where: { id: recipientId }, select: { id: true, displayName: true, city: true, avatarUrl: true } });
  if (!recipient) return res.status(404).json({ error: "Member not found." });
  const existing = await prisma.conversation.findFirst({ where: { AND: [{ members: { some: { userId: req.user.id } } }, { members: { some: { userId: recipientId } } }] }, include: { members: true } });
  if (existing && existing.members.length === 2) return res.json({ id: existing.id, otherUser: recipient });
  const conversation = await prisma.conversation.create({ data: { members: { create: [{ userId: req.user.id }, { userId: recipientId }] } } });
  res.status(201).json({ id: conversation.id, otherUser: recipient });
});
app.get("/api/v1/conversations/:id/messages", auth, async (req: AuthedRequest, res) => {
  const conversationId = String(req.params.id);
  const member = await prisma.conversationMember.findUnique({ where: { conversationId_userId: { conversationId, userId: req.user.id } } });
  if (!member) return res.status(403).json({ error: "You are not a member of this conversation." });
  await prisma.conversationMember.update({ where: { id: member.id }, data: { lastReadAt: new Date() } });
  const messages = await prisma.message.findMany({ where: { conversationId }, orderBy: { createdAt: "desc" }, take: 50, include: { sender: { select: { id: true, displayName: true } } } });
  res.setHeader("Cache-Control", "no-store");
  res.json({ items: messages.reverse() });
});
app.post("/api/v1/conversations/:id/messages", auth, async (req: AuthedRequest, res) => {
  const conversationId = String(req.params.id);
  const member = await prisma.conversationMember.findUnique({ where: { conversationId_userId: { conversationId, userId: req.user.id } } });
  if (!member) return res.status(403).json({ error: "You are not a member of this conversation." });
  const body = cleanText(req.body?.body, 4000);
  if (!body) return res.status(400).json({ error: "Write a message before sending." });
  const message = await prisma.message.create({ data: { conversationId, senderId: req.user.id, body }, include: { sender: { select: { id: true, displayName: true } } } });
  await prisma.conversation.update({ where: { id: conversationId }, data: { updatedAt: new Date() } });
  res.status(201).json({ message });
});

const io=new Server(server,{cors:{origin:origins,credentials:true}});
io.on("connection",socket=>socket.emit("server:ready",{connected:true}));
server.listen(port,"0.0.0.0",()=>console.log(`CIVITAS API listening on port ${port}`));
