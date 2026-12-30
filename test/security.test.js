import {test} from 'node:test';
import assert from 'node:assert/strict';
import {passwordHash,matches,digest,readToken} from '../server/security.js';
test('password hashes use independent salts',async()=>{const a=await passwordHash('example password');const b=await passwordHash('example password');assert.notEqual(a,b);assert.equal(await matches('example password',a),true);assert.equal(await matches('wrong',a),false);});
test('cookie parser rejects malformed or nonhex tokens',()=>{assert.equal(readToken({headers:{cookie:'sprintdesk=bad'}}),null);assert.equal(readToken({headers:{cookie:'foo=bar; sprintdesk='+'a'.repeat(64)}}),'a'.repeat(64));});
test('token digest uses 256 bits',()=>{assert.match(digest('x'),/^[a-f0-9]{64}$/);assert.notEqual(digest('x'),digest('y'));});
