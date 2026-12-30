import express from 'express';
import helmet from 'helmet';
import {rateLimit} from 'express-rate-limit';
import {z} from 'zod';
import mongoose from 'mongoose';
import path from 'node:path';
import {fileURLToPath} from 'node:url';
import {User,Ticket,Session} from './models.js';
import {passwordHash,matches,createSession,requireUser,readToken,digest,cookieOptions} from './security.js';
const statuses=['Backlog','In progress','Review','Done'];
const priorities=['Low','Medium','High','Urgent'];
const credentials=z.object({email:z.string().trim().email().max(200).transform(v=>v.toLowerCase()),password:z.string().min(10).max(128)});
const signup=credentials.extend({name:z.string().trim().min(2).max(80)});
const date=z.string().regex(/^\d{4}-\d{2}-\d{2}$/).refine(v=>{const d=new Date(v+'T00:00:00Z');return !Number.isNaN(d.getTime())&&d.toISOString().slice(0,10)===v;});
const ticket=z.object({title:z.string().trim().min(1).max(140),description:z.string().max(3000).default(''),project:z.string().trim().min(1).max(60),status:z.enum(statuses).default('Backlog'),priority:z.enum(priorities).default('Medium'),dueDate:date.nullable().default(null)}).strict();
const patch=z.object({title:z.string().trim().min(1).max(140).optional(),description:z.string().max(3000).optional(),project:z.string().trim().min(1).max(60).optional(),status:z.enum(statuses).optional(),priority:z.enum(priorities).optional(),dueDate:date.nullable().optional(),revision:z.number().int().nonnegative()}).strict();
const params=z.object({status:z.enum(statuses).optional(),priority:z.enum(priorities).optional(),project:z.string().max(60).optional(),q:z.string().max(120).optional(),page:z.coerce.number().int().min(1).max(1000).default(1),limit:z.coerce.number().int().min(1).max(100).default(30)}).strict();
const safeUser=u=>({id:u.id,email:u.email,name:u.name});
const wrap=fn=>(req,res,next)=>Promise.resolve(fn(req,res,next)).catch(next);
export function makeApp({serveClient=false}={}){
 const app=express();
 app.disable('x-powered-by');
 app.use(helmet({contentSecurityPolicy:{directives:{defaultSrc:["'self'"],styleSrc:["'self'","'unsafe-inline'"],imgSrc:["'self'","data:"]}}}));
 app.use(express.json({limit:'32kb'}));
 app.use('/api',(req,res,next)=>{
  if(!['GET','HEAD','OPTIONS'].includes(req.method)&&req.get('x-sprintdesk-request')!=='1')return res.status(403).json({error:'Invalid request header'});
  next();
 });
 app.get('/api/health',(_,res)=>res.status(mongoose.connection.readyState===1?200:503).json({database:mongoose.connection.readyState===1?'connected':'unavailable'}));
 const authLimit=rateLimit({windowMs:15*60*1000,limit:30,standardHeaders:'draft-8',legacyHeaders:false,message:{error:'Too many attempts; try again later'}});
 app.post('/api/auth/register',authLimit,wrap(async(req,res)=>{
  const {name,email,password}=signup.parse(req.body);
  const user=await User.create({name,email,passwordHash:await passwordHash(password)});
  await createSession(user.id,res);res.status(201).json(safeUser(user));
 }));
 app.post('/api/auth/login',authLimit,wrap(async(req,res)=>{
  const {email,password}=credentials.parse(req.body);
  const user=await User.findOne({email}).select('+passwordHash');
  if(!user||!await matches(password,user.passwordHash))return res.status(401).json({error:'Invalid email or password'});
  await createSession(user.id,res);res.json(safeUser(user));
 }));
 app.post('/api/auth/logout',wrap(async(req,res)=>{
  const token=readToken(req);if(token)await Session.deleteOne({tokenHash:digest(token)});
  res.clearCookie('sprintdesk',cookieOptions).status(204).end();
 }));
 app.get('/api/auth/me',requireUser,(req,res)=>res.json(safeUser(req.user)));
 const api=express.Router();api.use(requireUser);app.use('/api',api);
 api.get('/tickets',wrap(async(req,res)=>{
  const {status,priority,project,q,page,limit}=params.parse(req.query);
  const filter={owner:req.user._id};
  if(status)filter.status=status;if(priority)filter.priority=priority;if(project)filter.project=project;
  if(q){const literal=q.replace(/[.*+?^${}()|[\]\\]/g,'\\$&');filter.$or=[{title:{$regex:literal,$options:'i'}},{description:{$regex:literal,$options:'i'}}];}
  const [items,total]=await Promise.all([Ticket.find(filter).sort({updatedAt:-1,_id:-1}).skip((page-1)*limit).limit(limit),Ticket.countDocuments(filter)]);
  res.json({items,total,page,limit});
 }));
 api.get('/stats',wrap(async(req,res)=>{
  const owner=req.user._id;const today=new Date().toISOString().slice(0,10);
  const [statusRows,priorityRows,projects,overdue]=await Promise.all([
   Ticket.aggregate([{$match:{owner}},{$group:{_id:'$status',count:{$sum:1}}}]),
   Ticket.aggregate([{$match:{owner}},{$group:{_id:'$priority',count:{$sum:1}}}]),
   Ticket.distinct('project',{owner}),
   Ticket.countDocuments({owner,status:{$ne:'Done'},dueDate:{$type:'string',$lt:today}})
  ]);
  const byStatus=Object.fromEntries(statuses.map(s=>[s,statusRows.find(r=>r._id===s)?.count||0]));
  const byPriority=Object.fromEntries(priorities.map(s=>[s,priorityRows.find(r=>r._id===s)?.count||0]));
  res.json({byStatus,byPriority,projects,overdue,total:Object.values(byStatus).reduce((a,b)=>a+b,0)});
 }));
 api.post('/tickets',wrap(async(req,res)=>res.status(201).json(await Ticket.create({...ticket.parse(req.body),owner:req.user._id}))));
 api.patch('/tickets/:id',wrap(async(req,res)=>{
  if(!mongoose.isValidObjectId(req.params.id))return res.status(404).json({error:'Ticket not found'});
  const {revision,...changes}=patch.parse(req.body);
  const filter={_id:req.params.id,owner:req.user._id};
  const existing=await Ticket.findOne(filter);
  if(!existing)return res.status(404).json({error:'Ticket not found'});
  const update={$set:changes,$inc:{revision:1}};
  if(changes.status&&changes.status!==existing.status)update.$push={history:{$each:[{from:existing.status,to:changes.status,at:new Date()}],$slice:-100}};
  const result=await Ticket.findOneAndUpdate({...filter,revision},update,{returnDocument:'after',runValidators:true});
  if(!result)return res.status(409).json({error:'Ticket changed. Refresh and retry.'});res.json(result);
 }));
 api.delete('/tickets/:id',wrap(async(req,res)=>{
  if(!mongoose.isValidObjectId(req.params.id))return res.status(404).json({error:'Ticket not found'});
  const result=await Ticket.deleteOne({_id:req.params.id,owner:req.user._id});
  if(!result.deletedCount)return res.status(404).json({error:'Ticket not found'});
  res.status(204).end();
 }));
 app.use('/api',(_req,res)=>res.status(404).json({error:'Route not found'}));
 if(serveClient){const dist=fileURLToPath(new URL('../client/dist/',import.meta.url));app.use(express.static(dist));app.get(/.*/,(_req,res)=>res.sendFile(path.join(dist,'index.html')));}
 app.use((err,_req,res,_next)=>{
  if(err instanceof z.ZodError)return res.status(400).json({error:err.issues.map(i=>i.path.join('.')+': '+i.message).join('; ')});
  if(err.code===11000)return res.status(409).json({error:'Email already registered'});
  if(err.status===400||err.status===413)return res.status(err.status).json({error:'Invalid or oversized request'});
  console.error(err.name);res.status(500).json({error:'Unexpected server error'});
 });
 return app;
}
