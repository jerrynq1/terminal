'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');

function loadMath(){
  const window = {};
  const document = {
    readyState:'loading',
    addEventListener(){},
    getElementById(){return null},
    createElement(){return {style:{},appendChild(){},replaceChildren(){}}}
  };
  const context = {
    window,document,console,Date,Intl,Math,Number,String,Object,Array,Map,Set,Promise,Error,
    C:{sym:'NAS100'},CT:{sym:{req:'NAS100'},bid:2730980000,lastSpot:Date.now()},agg:[{close:27300}],
    setInterval(){return 1},clearInterval(){},
    addEventListener(){},fetch:async()=>{throw new Error('network disabled in unit test')}
  };
  vm.runInNewContext(fs.readFileSync(path.join(__dirname,'..','js','options-intelligence.js'),'utf8'),context,
    {filename:'options-intelligence.js'});
  return window.OptionsIntelligenceMath;
}
const math=loadMath();

test('single-strike cluster expands to neighboring real strike boundaries',()=>{
  const z=math.makeClusters([{strike:100,value:100}],90,3,[90,100,110]);
  assert.equal(z.length,1);
  assert.equal(z[0].low,95);
  assert.equal(z[0].high,105);
});

test('cluster boundaries use actual asymmetric neighboring strike spacing',()=>{
  const z=math.makeClusters([{strike:100,value:100}],90,3,[90,100,115]);
  assert.equal(z[0].low,95);
  assert.equal(z[0].high,107.5);
});

test('no meaningful zone is fabricated when the chain has only one strike',()=>{
  assert.equal(math.makeClusters([{strike:100,value:100}],90,3,[100]).length,0);
});

test('missing OI and volume remain null rather than being coerced to zero',()=>{
  const rows=[
    {side:'C',strike:95,oi:null,volume:null,iv:.25,gamma:null,delta:null,multiplier:null},
    {side:'P',strike:100,oi:null,volume:null,iv:.25,gamma:null,delta:null,multiplier:null},
    {side:'C',strike:105,oi:null,volume:null,iv:.25,gamma:null,delta:null,multiplier:null}
  ];
  const out=math.calculate(rows,100,'2027-01-15');
  assert.equal(out.quality.oiCoverage,0);
  assert.equal(out.quality.volumeCoverage,0);
  assert.ok(out.perStrike.every(x=>x.oi===null&&x.volume===null));
  assert.equal(out.oiZones.length,0);
  assert.equal(out.volumeZones.length,0);
  assert.equal(out.anomaly.length,0);
});

test('missing contract multiplier is not silently replaced with 100',()=>{
  const rows=[
    {side:'C',strike:95,oi:10,volume:1,iv:.25,gamma:.01,delta:.5,multiplier:null},
    {side:'P',strike:100,oi:20,volume:1,iv:.25,gamma:.01,delta:-.5,multiplier:null},
    {side:'C',strike:105,oi:10,volume:1,iv:.25,gamma:.01,delta:.5,multiplier:null}
  ];
  const out=math.calculate(rows,100,'2027-01-15');
  assert.equal(out.quality.multiplierCoverage,0);
  assert.equal(out.quality.validModelCoverage,0);
  assert.equal(out.maxPain,null);
  assert.equal(out.gammaFlip,null);
});

test('no positive OI does not generate a fabricated Max Pain level',()=>{
  const rows=[
    {side:'C',strike:95,oi:null,volume:0,iv:.25,gamma:null,delta:null,multiplier:null},
    {side:'P',strike:100,oi:null,volume:0,iv:.25,gamma:null,delta:null,multiplier:null}
  ];
  assert.equal(math.calculate(rows,100,'2027-01-15').maxPain,null);
});

test('reported zero OI is distinct from missing OI in volume/OI anomaly detection',()=>{
  const rows=[
    {side:'C',strike:95,oi:0,volume:20,iv:.25,gamma:null,delta:null,multiplier:100},
    {side:'P',strike:100,oi:null,volume:50,iv:.25,gamma:null,delta:null,multiplier:100},
    {side:'C',strike:105,oi:10,volume:5,iv:.25,gamma:null,delta:null,multiplier:100}
  ];
  const out=math.calculate(rows,100,'2027-01-15');
  const zeroOi=out.perStrike.find(x=>x.strike===95);
  const missingOi=out.perStrike.find(x=>x.strike===100);
  assert.equal(zeroOi.oi,0);
  assert.equal(missingOi.oi,null);
  assert.ok(out.anomaly.some(x=>x.strike===95&&x.ratio===Infinity));
  assert.ok(!out.anomaly.some(x=>x.strike===100));
});

test('current NAS100 price prefers fresh matching cTrader bid over candle close',()=>{
  assert.equal(math.currentNasPrice(),27309.8);
});
