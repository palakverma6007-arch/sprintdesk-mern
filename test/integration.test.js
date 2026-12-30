import {before,after,test} from 'node:test';
import assert from 'node:assert/strict';
import request from 'supertest';
import mongoose from 'mongoose';
import {MongoMemoryServer} from 'mongodb-memory-server';
import {makeApp} from '../server/app.js';
import {Session,User} from '../server/models.js';
let mongo,app,a,b,id;
const header={'X-SprintDesk-Request':'1'};
const pw='correct horse battery staple';
const payload={title:'Design login',project:'Launch',description:'Add accessibility',priority:'High',status:'Backlog',dueDate:'2020-01-01'};
before(async()=>{mongo=await MongoMemoryServer.create({binary:{version:'7.0.24'}});await mongoose.connect(mongo.getUri());await Promise.all([User.init(),Session.init()]);app=makeApp();a=request.agent(app);b=request.agent(app);});
after(async()=>{await mongoose.disconnect();await mongo?.stop();});
test('health reports actual database connection',async()=>{assert.equal((await request(app).get('/api/health').expect(200)).body.database,'connected');});
test('anonymous access denied and cross-site write header required',async()=>{await request(app).get('/api/tickets').expect(401);await request(app).post('/api/auth/register').send({}).expect(403);});
test('register stores salted password and session hash; cookie is HttpOnly',async()=>{
 const r=await a.post('/api/auth/register').set(header).send({name:'Demo A',email:'a@example.test',password:pw}).expect(201);
 assert.equal(r.body.email,'a@example.test');assert.ok(!r.body.passwordHash);assert.match(r.headers['set-cookie'][0],/HttpOnly/);
 const u=await User.findOne({email:'a@example.test'}).select('+passwordHash');assert.notEqual(u.passwordHash,pw);
 const s=await Session.findOne({user:u._id});assert.match(s.tokenHash,/^[a-f0-9]{64}$/);assert.ok(!r.headers['set-cookie'][0].includes(s.tokenHash));
 await b.post('/api/auth/register').set(header).send({name:'Demo B',email:'b@example.test',password:pw}).expect(201);
});
test('duplicate email and weak password rejected',async()=>{
 await request(app).post('/api/auth/register').set(header).send({name:'Duplicate',email:'A@example.test',password:pw}).expect(409);
 await request(app).post('/api/auth/register').set(header).send({name:'Weak',email:'c@example.test',password:'short'}).expect(400);
});
test('wrong credentials denied; me endpoint works',async()=>{
 await request(app).post('/api/auth/login').set(header).send({email:'a@example.test',password:'wrongpassword'}).expect(401);
 assert.equal((await a.get('/api/auth/me').expect(200)).body.name,'Demo A');
});
test('create validates unknown fields, dates and priority',async()=>{
 await a.post('/api/tickets').set(header).send({...payload,owner:'x'}).expect(400);
 await a.post('/api/tickets').set(header).send({...payload,dueDate:'2026-02-31'}).expect(400);
 await a.post('/api/tickets').set(header).send({...payload,priority:'Other'}).expect(400);
 const r=await a.post('/api/tickets').set(header).send(payload).expect(201);id=r.body._id;assert.equal(r.body.revision,0);
});
test('tenant isolation for reads, modifications, deletes and stats',async()=>{
 assert.equal((await b.get('/api/tickets').expect(200)).body.total,0);
 assert.equal((await b.get('/api/stats').expect(200)).body.total,0);
 await b.patch('/api/tickets/'+id).set(header).send({revision:0,status:'Done'}).expect(404);
 await b.delete('/api/tickets/'+id).set(header).expect(404);
});
test('search treats regex as literal and pagination validates values',async()=>{
 assert.equal((await a.get('/api/tickets?q=login').expect(200)).body.total,1);
 assert.equal((await a.get('/api/tickets?q=.*').expect(200)).body.total,0);
 await a.get('/api/tickets?page=-1').expect(400);
 assert.equal((await a.get('/api/tickets?priority=Low').expect(200)).body.total,0);
});
test('status transition records history and rejects stale revision',async()=>{
 const r=await a.patch('/api/tickets/'+id).set(header).send({revision:0,status:'In progress'}).expect(200);
 assert.equal(r.body.history[0].from,'Backlog');assert.equal(r.body.revision,1);
 await a.patch('/api/tickets/'+id).set(header).send({revision:0,status:'Done'}).expect(409);
});
test('aggregation counts status, priority and overdue',async()=>{
 let r=await a.get('/api/stats').expect(200);assert.equal(r.body.byStatus['In progress'],1);assert.equal(r.body.byPriority.High,1);assert.equal(r.body.overdue,1);
 await a.patch('/api/tickets/'+id).set(header).send({revision:1,status:'Done'}).expect(200);
 r=await a.get('/api/stats').expect(200);assert.equal(r.body.byStatus.Done,1);assert.equal(r.body.overdue,0);
});
test('delete then logout invalidates session; login restores access',async()=>{
 await a.delete('/api/tickets/'+id).set(header).expect(204);
 assert.equal((await a.get('/api/tickets').expect(200)).body.total,0);
 await a.post('/api/auth/logout').set(header).expect(204);await a.get('/api/auth/me').expect(401);
 await a.post('/api/auth/login').set(header).send({email:'a@example.test',password:pw}).expect(200);await a.get('/api/auth/me').expect(200);
});
