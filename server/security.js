import {scrypt, randomBytes, timingSafeEqual,createHash} from 'node:crypto';
import {promisify} from 'node:util';
import {Session} from './models.js';
const derive=promisify(scrypt);
export async function passwordHash(password){
 const salt=randomBytes(16).toString('hex');
 return salt+':'+(await derive(password,salt,64)).toString('hex');
}
export async function matches(password,stored){
 const [salt,hash]=stored.split(':');
 const expected=Buffer.from(hash,'hex');
 const actual=await derive(password,salt,64);
 return expected.length===actual.length && timingSafeEqual(expected,actual);
}
export const digest=token=>createHash('sha256').update(token).digest('hex');
export const cookieOptions={httpOnly:true,sameSite:'strict',secure:process.env.NODE_ENV==='production',path:'/'};
export function readToken(req){
 const raw=(req.headers.cookie||'').split(';').map(x=>x.trim()).find(x=>x.startsWith('sprintdesk='));
 const value=raw?.slice('sprintdesk='.length);
 return /^[a-f0-9]{64}$/.test(value||'')?value:null;
}
export async function createSession(user,res){
 const token=randomBytes(32).toString('hex');
 const maxAge=24*60*60*1000;
 await Session.create({user,tokenHash:digest(token),expiresAt:new Date(Date.now()+maxAge)});
 res.cookie('sprintdesk',token,{...cookieOptions,maxAge});
}
export async function requireUser(req,res,next){
 try {
  const token=readToken(req);
  const session=token&&await Session.findOne({tokenHash:digest(token),expiresAt:{$gt:new Date()}}).populate('user','name email');
  if(!session?.user)return res.status(401).json({error:'Sign in required'});
  req.user=session.user;req.session=session;next();
 }catch(error){next(error);}
}
