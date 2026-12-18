'use strict';
const assert=require('node:assert/strict');
const fs=require('node:fs');
const vm=require('node:vm');
const source=fs.readFileSync(require('node:path').join(__dirname,'../js/quantower-feed.js'),'utf8');
const events=[];
const sandbox={console,Date,Math,JSON,Map,Set,Promise,Number,String,Array,Object,RegExp,Error,
  localStorage:{setItem(){}},window:{dispatchEvent:e=>events.push(e)},CustomEvent:function(type,init){this.type=type;this.detail=init?.detail},
  C:{sym:'NQ'},m1:[],FPM:new Map(),FPV:0,FPLV:0,status(){},u2s:s=>s,s2u:s=>s,SUB:()=>false};
vm.createContext(sandbox);vm.runInContext(source,sandbox);
vm.runInContext(`qtQuote({quote:{bid:20000.00,ask:20000.25}});qtTrade({tradeTime:'2026-12-18T10:00:01.000Z',symbol:{name:'NQ'},trade:{price:20000.25,size:3,aggressor:'Buy',tradeId:'t1'}});`,sandbox);
assert.equal(vm.runInContext("QTS.bid",sandbox),2000000000);
assert.equal(vm.runInContext("QTS.ask",sandbox),2000025000);
assert.equal(sandbox.m1.length,1);
assert.equal(sandbox.m1[0][1],20000.25);
assert.equal(sandbox.m1[0][5],3);
assert.equal(vm.runInContext("BTE.size",sandbox),1);
assert.equal(sandbox.FPM.size,1);
assert.equal(vm.runInContext("QT.tradeCount",sandbox),1);
console.log('PASS: Quantower NQ quote/trade normalization, live OHLCV, footprint and big-trade storage');
