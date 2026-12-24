import dotenv from "dotenv";\ndotenv.config({path:process.env.ENV_FILE??"../../.env"});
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
function setSession(res:Response,token:string){res.cookie(COOKIE,token,{httpOnly:true,secure:process.env.NODE_ENV==="production",sameSite:"lax",path:"/",maxAge:SESSION_DAYS*24*60*60*1000});}
async function issueSession(userId:string,res:Response){const token=randomBytes(32).toString("hex");await prisma.session.create({data:{tokenHash:hash(token),userId,expiresAt:new Date(Date.now()+SESSION_DAYS*86400000)}});setSession(res,token);}
app.get("/api/health",(_req,res)=>res.json({status:"ok",service:"civitas-api",timestamp:new Date().toISOString()}));
app.get("/api/v1",(_req,res)=>res.json({name:"CIVITAS API",version:"v1",status:"ready"}));

app.post("/api/v1/auth/signup",async(req,res)=>{try{const {displayName,email,password,city}=req.body??{};if(typeof displayName!=="string"||displayName.trim().length<2||displayName.trim().length>60)return res.status(400).json({error:"Name must be between 2 and 60 characters."});if(typeof email!=="string"||!/^\S+@\S+\.\S+$/.test(email)||email.length>254)return res.status(400).json({error:"Enter a valid email address."});if(typeof password!=="string"||password.length<8||password.length>72)return res.status(400).json({error:"Password must be at least 8 characters."});const normalized=email.trim().toLowerCase();if(await prisma.user.findUnique({where:{email:normalized}}))return res.status(409).json({error:"An account with this email already exists."});const user=await prisma.user.create({data:{displayName:displayName.trim(),email:normalized,passwordHash:await bcrypt.hash(password,12),city:typeof city==="string"?city.trim().slice(0,80):null}});await issueSession(user.id,res);return res.status(201).json({user:publicUser(user)});}catch(e){console.error(e);return res.status(500).json({error:"Unable to create account. Check database configuration."});}});
app.post("/api/v1/auth/login",async(req,res)=>{try{const {email,password}=req.body??{};if(typeof email!=="string"||typeof password!=="string")return res.status(400).json({error:"Email and password are required."});const user=await prisma.user.findUnique({where:{email:email.trim().toLowerCase()}});if(!user||!await bcrypt.compare(password,user.passwordHash))return res.status(401).json({error:"Email or password is incorrect."});await issueSession(user.id,res);return res.json({user:publicUser(user)});}catch(e){console.error(e);return res.status(500).json({error:"Unable to sign in."});}});
app.post("/api/v1/auth/logout",async(req,res)=>{const token=req.cookies?.[COOKIE];if(token)await prisma.session.deleteMany({where:{tokenHash:hash(token)}});res.clearCookie(COOKIE,{httpOnly:true,secure:process.env.NODE_ENV==="production",sameSite:"lax",path:"/"});res.json({ok:true});});
app.get("/api/v1/auth/me",auth,async(req:AuthedRequest,res)=>res.json({user:publicUser(req.user)}));
app.get("/api/v1/profile",auth,async(req:AuthedRequest,res)=>res.json({profile:publicUser(req.user)}));
app.patch("/api/v1/profile",auth,async(req:AuthedRequest,res)=>{const {displayName,bio,city,interests}=req.body??{};const data:any={};if(displayName!==undefined){if(typeof displayName!=="string"||displayName.trim().length<2||displayName.trim().length>60)return res.status(400).json({error:"Name must be between 2 and 60 characters."});data.displayName=displayName.trim();}if(bio!==undefined){if(typeof bio!=="string"||bio.length>280)return res.status(400).json({error:"Bio must be 280 characters or fewer."});data.bio=bio.trim();}if(city!==undefined){if(typeof city!=="string"||city.length>80)return res.status(400).json({error:"City must be 80 characters or fewer."});data.city=city.trim();}if(interests!==undefined){if(!Array.isArray(interests)||interests.length>12||interests.some((v:any)=>typeof v!=="string"||v.length>32))return res.status(400).json({error:"Choose up to 12 valid interests."});data.interests=[...new Set(interests)];}const user=await prisma.user.update({where:{id:req.user.id},data});res.json({profile:publicUser(user)});});
app.get("/api/v1/feed",auth,async(_req,res)=>{const posts=await prisma.post.findMany({where:{visibility:"public"},orderBy:{createdAt:"desc"},take:30,include:{author:{select:{id:true,displayName:true,avatarUrl:true,city:true}}}});res.json({items:posts});});

const io=new Server(server,{cors:{origin:origins,credentials:true}});
io.on("connection",socket=>socket.emit("server:ready",{connected:true}));
server.listen(port,"0.0.0.0",()=>console.log(`CIVITAS API listening on port ${port}`));
