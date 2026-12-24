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
async function auth(req:AuthedRequest,res:Response,next:NextFunction){try{const token=req.cookies?.[COOKIE];if(!token)return res.status(401).json({error:"Authentication required."});const session=await prisma.session.findUnique({where:{tokenHash:hash(token)},include:{user:true}});if(!session||session.expiresAt<new Date()){if(session)await prisma.session.delete({where:{id:session.id}});res.clearCookie(COOKIE);return res.status(401).json({error:"Session expired. Please sign in again."});}req.user=session.user;next();}catch{return res.status(500).json({error:"Unable to verify session."});}}
function setSession(res:Response,token:string){const sameSite=(process.env.COOKIE_SAME_SITE??"lax") as "lax"|"strict"|"none";res.cookie(COOKIE,token,{httpOnly:true,secure:process.env.NODE_ENV==="production"||sameSite==="none",sameSite,path:"/",maxAge:SESSION_DAYS*24*60*60*1000});}
async function issueSession(userId:string,res:Response){const token=randomBytes(32).toString("hex");await prisma.session.create({data:{tokenHash:hash(token),userId,expiresAt:new Date(Date.now()+SESSION_DAYS*86400000)}});setSession(res,token);}
app.get("/api/health",(_req,res)=>res.json({status:"ok",service:"civitas-api",timestamp:new Date().toISOString()}));
app.get("/api/v1",(_req,res)=>res.json({name:"CIVITAS API",version:"v1",status:"ready"}));

app.post("/api/v1/auth/signup",async(req,res)=>{try{const {displayName,email,password,city}=req.body??{};if(typeof displayName!=="string"||displayName.trim().length<2||displayName.trim().length>60)return res.status(400).json({error:"Name must be between 2 and 60 characters."});if(typeof email!=="string"||!/^\S+@\S+\.\S+$/.test(email)||email.length>254)return res.status(400).json({error:"Enter a valid email address."});if(typeof password!=="string"||password.length<8||password.length>72)return res.status(400).json({error:"Password must be at least 8 characters."});const normalized=email.trim().toLowerCase();if(await prisma.user.findUnique({where:{email:normalized}}))return res.status(409).json({error:"An account with this email already exists."});const user=await prisma.user.create({data:{displayName:displayName.trim(),email:normalized,passwordHash:await bcrypt.hash(password,12),city:typeof city==="string"?city.trim().slice(0,80):null}});await issueSession(user.id,res);return res.status(201).json({user:publicUser(user)});}catch(e){console.error(e);return res.status(500).json({error:"Unable to create account. Check database configuration."});}});
app.post("/api/v1/auth/login",async(req,res)=>{try{const {email,password}=req.body??{};if(typeof email!=="string"||typeof password!=="string")return res.status(400).json({error:"Email and password are required."});const user=await prisma.user.findUnique({where:{email:email.trim().toLowerCase()}});if(!user||!await bcrypt.compare(password,user.passwordHash))return res.status(401).json({error:"Email or password is incorrect."});await issueSession(user.id,res);return res.json({user:publicUser(user)});}catch(e){console.error(e);return res.status(500).json({error:"Unable to sign in."});}});
app.post("/api/v1/auth/logout",async(req,res)=>{const token=req.cookies?.[COOKIE];if(token)await prisma.session.deleteMany({where:{tokenHash:hash(token)}});res.clearCookie(COOKIE,{httpOnly:true,secure:process.env.NODE_ENV==="production"||process.env.COOKIE_SAME_SITE==="none",sameSite:(process.env.COOKIE_SAME_SITE??"lax") as "lax"|"strict"|"none",path:"/"});res.json({ok:true});});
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



const meetupMember = async (meetupId: string, userId: string) => prisma.meetupParticipant.findUnique({ where: { meetupId_userId: { meetupId, userId } } });
app.post("/api/v1/meetups", auth, async (req: AuthedRequest, res) => {
  const title = cleanText(req.body?.title, 100);
  const destinationName = cleanText(req.body?.destinationName, 160);
  const destinationLat = Number(req.body?.destinationLat), destinationLng = Number(req.body?.destinationLng);
  const hours = Math.min(24, Math.max(1, Number(req.body?.expiresInHours) || 4));
  if (title.length < 3 || !destinationName || !Number.isFinite(destinationLat) || !Number.isFinite(destinationLng) || Math.abs(destinationLat) > 90 || Math.abs(destinationLng) > 180) return res.status(400).json({ error: "Add a meetup title and choose a valid destination on the map." });
  const inviteCode = randomBytes(4).toString("hex").toUpperCase();
  const meetup = await prisma.meetup.create({ data: { title, destinationName, destinationLat, destinationLng, inviteCode, createdById: req.user.id, expiresAt: new Date(Date.now() + hours * 3600000), participants: { create: { userId: req.user.id, role: "host" } } } });
  res.status(201).json({ meetup });
});
app.get("/api/v1/meetups", auth, async (req: AuthedRequest, res) => {
  const memberships = await prisma.meetupParticipant.findMany({ where: { userId: req.user.id, meetup: { expiresAt: { gt: new Date() } } }, include: { meetup: { include: { _count: { select: { participants: true } } } } }, orderBy: { joinedAt: "desc" } });
  res.json({ items: memberships.map(m => ({ ...m.meetup, myRole: m.role, myStatus: m.status })) });
});
app.post("/api/v1/meetups/join", auth, async (req: AuthedRequest, res) => {
  const inviteCode = cleanText(req.body?.inviteCode, 12).toUpperCase();
  const meetup = await prisma.meetup.findUnique({ where: { inviteCode } });
  if (!meetup || meetup.expiresAt <= new Date()) return res.status(404).json({ error: "This invite code is invalid or the meetup has expired." });
  await prisma.meetupParticipant.upsert({ where: { meetupId_userId: { meetupId: meetup.id, userId: req.user.id } }, create: { meetupId: meetup.id, userId: req.user.id }, update: {} });
  res.json({ meetup });
});
app.get("/api/v1/meetups/:id", auth, async (req: AuthedRequest, res) => {
  const id = String(req.params.id);
  if (!await meetupMember(id, req.user.id)) return res.status(403).json({ error: "Join this meetup to view its participants." });
  await prisma.liveLocationShare.deleteMany({ where: { meetupId: id, expiresAt: { lte: new Date() } } });
  const meetup = await prisma.meetup.findUnique({ where: { id }, include: { participants: { include: { user: { select: { id: true, displayName: true, avatarUrl: true } } }, orderBy: { joinedAt: "asc" } }, liveLocations: { where: { expiresAt: { gt: new Date() } }, include: { user: { select: { id: true, displayName: true, avatarUrl: true } } } }, checkIns: { where: { createdAt: { gt: new Date(Date.now() - 24 * 3600000) } }, orderBy: { createdAt: "desc" }, take: 30, include: { user: { select: { id: true, displayName: true } } } }, safetyAlerts: { where: { resolvedAt: null }, orderBy: { createdAt: "desc" }, take: 10, include: { user: { select: { id: true, displayName: true } } } } } });
  if (!meetup) return res.status(404).json({ error: "Meetup not found." });
  res.json({ meetup, currentUserId: req.user.id });
});
app.put("/api/v1/meetups/:id/location", auth, async (req: AuthedRequest, res) => {
  const meetupId = String(req.params.id);
  if (!await meetupMember(meetupId, req.user.id)) return res.status(403).json({ error: "You are not a participant in this meetup." });
  const latitude = Number(req.body?.latitude), longitude = Number(req.body?.longitude), accuracy = Number(req.body?.accuracy);
  if (!Number.isFinite(latitude) || !Number.isFinite(longitude) || Math.abs(latitude) > 90 || Math.abs(longitude) > 180) return res.status(400).json({ error: "A valid GPS position is required." });
  const share = await prisma.liveLocationShare.upsert({ where: { meetupId_userId: { meetupId, userId: req.user.id } }, create: { meetupId, userId: req.user.id, latitude, longitude, accuracy: Number.isFinite(accuracy) ? Math.max(0, accuracy) : null, expiresAt: new Date(Date.now() + 90000) }, update: { latitude, longitude, accuracy: Number.isFinite(accuracy) ? Math.max(0, accuracy) : null, expiresAt: new Date(Date.now() + 90000) } });
  res.json({ shared: true, updatedAt: share.updatedAt, expiresAt: share.expiresAt });
});
app.delete("/api/v1/meetups/:id/location", auth, async (req: AuthedRequest, res) => {
  const meetupId = String(req.params.id);
  await prisma.liveLocationShare.deleteMany({ where: { meetupId, userId: req.user.id } });
  res.json({ shared: false });
});
app.post("/api/v1/meetups/:id/check-in", auth, async (req: AuthedRequest, res) => {
  const meetupId = String(req.params.id);
  if (!await meetupMember(meetupId, req.user.id)) return res.status(403).json({ error: "You are not a participant in this meetup." });
  const status = req.body?.status === "arrived" ? "arrived" : "safe";
  const note = cleanText(req.body?.note, 240) || null;
  const checkIn = await prisma.safetyCheckIn.create({ data: { meetupId, userId: req.user.id, status, note } });
  if (status === "arrived") await prisma.meetupParticipant.update({ where: { meetupId_userId: { meetupId, userId: req.user.id } }, data: { status: "arrived" } });
  res.status(201).json({ checkIn });
});
app.post("/api/v1/meetups/:id/sos", auth, async (req: AuthedRequest, res) => {
  const meetupId = String(req.params.id);
  if (!await meetupMember(meetupId, req.user.id)) return res.status(403).json({ error: "You are not a participant in this meetup." });
  const message = cleanText(req.body?.message, 240) || "I need assistance. Please contact me.";
  const alert = await prisma.safetyAlert.create({ data: { meetupId, userId: req.user.id, type: "sos", message } });
  res.status(201).json({ alert, notifiedParticipants: await prisma.meetupParticipant.count({ where: { meetupId, userId: { not: req.user.id } } }) });
});
app.post("/api/v1/meetups/:id/sos/:alertId/resolve", auth, async (req: AuthedRequest, res) => {
  const meetupId = String(req.params.id);
  if (!await meetupMember(meetupId, req.user.id)) return res.status(403).json({ error: "You are not a participant in this meetup." });
  const alert = await prisma.safetyAlert.updateMany({ where: { id: String(req.params.alertId), meetupId, userId: req.user.id, resolvedAt: null }, data: { resolvedAt: new Date() } });
  res.json({ resolved: alert.count > 0 });
});

const io=new Server(server,{cors:{origin:origins,credentials:true}});
io.on("connection",socket=>socket.emit("server:ready",{connected:true}));
server.listen(port,"0.0.0.0",()=>console.log(`CIVITAS API listening on port ${port}`));
