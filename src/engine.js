/* LCAcid sound engine. VI / GI (parameter indexes) and TPL (the drum grooves) are injected above this code.
   Eight voices on one shared clock, run as one AudioWorklet. A voice is either a Pluck or a Drone, and a pluck voice
   whose Instrument is a drum plays that drum (see drums below) on its pattern instead: a Euclidean rhythm, or one of
   the grooves, whose steps Change swaps as the loop plays.
   A pluck voice runs its own generative pattern: a Euclidean rhythm thinned by Chance and broken up by
   Ratchet, Swing and Drift, playing notes from the shared scale chosen by Shape from a loop of random
   values that Change slowly rewrites, pulled toward the chord of the scene's progression. Every pattern choice is a hash of the voice's seed and the step
   number, so a scene starts and drifts the same way each time it plays. Each note blends five sounds:
   String (a Karplus-Strong plucked string), Tine (tuned resonators struck by a click), Glass (two-operator
   FM with an inharmonic ratio), Analog (saws and a square through a resonant filter) and Broken
   (a crushed, detuned string that drops out and smears into noise). Up to six notes ring at once.
   A drone voice is LCDrone's voice: five sources, filter and modulation, holding the voice's note.
   Every voice writes its own stereo pair, so the recorder gets one file per voice, plus one for the
   shared effects: sympathetic strings tuned to the scale, a ping-pong delay locked to the tempo, and
   LCDrone's reverb, glitch, Wear, master filter and performance pads.
   The Perform page's pattern pads change how the patterns play while they are held: Fill makes every voice as
   busy as it can be, Half time and Double time stretch or squeeze every grid, Drop mutes all but the lowest voice,
   Hold stops Change from rewriting the note loops, Octave up raises everything, and Strum and Cascade play the
   current chord across the voices, all at once or as a falling run. */
const NV=Object.keys(VI).length,N=128,REC=16384,R_=n=>Array.from({length:n},(_,i)=>i);
const TAB=4096,ST=new Float32Array(TAB+2);for(let i=0;i<TAB+2;i++)ST[i]=Math.sin(2*Math.PI*i/TAB);
const sn=p=>{p=(p-Math.floor(p))*TAB;const i=p|0;return ST[i]+(ST[i+1]-ST[i])*(p-i)};
const th=x=>{if(x>3)return 1;if(x<-3)return -1;const q=x*x;return x*(27+q)/(27+9*q)};
const SR=sampleRate,BL=4096,BM=BL-1,NP=6,FMIN=Math.max(25,SR/(BL-8)),cl=(x,a,b)=>x<a?a:x>b?b:x;
const RUM_D=Math.round(SR*.047),RUM_A=[Math.round(SR*.0126),Math.round(SR*.0051)],RUM_K=1-Math.exp(-2*Math.PI*120/SR);
/* smooths the corners of a saw or square so they don't alias */
const blep=(t,d)=>{if(t<d){t/=d;return t+t-t*t-1}if(t>1-d){t=(t-1)/d;return t*t+t+t+1}return 0};
const saw=(p,d)=>2*p-1-blep(p,d),pow2=n=>{let s=1;while(s<n)s*=2;return s};
/* repeat pitch in whole semitones, with a wide dead zone so the middle is exactly no change */
const PST=x=>Math.abs(x-.5)<.04?0:Math.round((x-.5)*24);
const on1=(x,on,u,d)=>on?Math.min(1,x+u):Math.max(0,x-d),ET=[.25,.5,.75,1,1.5,2,3,4];
const JUMP=[.5,2,1.5,.75,4/3,.25,4,.667];
const LUSH=[-1,-.62,-.23,.27,.58,1],LEN=[31.7,37.1,41.3,47.9,53.3,59.9,67.7,73.1];
/* the page sends, for each voice, the pitch of every scale step from 24 below its note to 24 above */
const SD=24,SW=2*SD+1,MAXS=32;
/* a repeatable random number from 0 to 1 for seed s, voice i, step n and purpose k */
const hs=(s,i,n,k)=>{let x=Math.imul(s+0x9e3779b9|0,0x85ebca6b)^Math.imul(i+1,0xc2b2ae35)^Math.imul(n+0x632be5ab|0,0x27d4eb2f)^Math.imul(k+1,0x165667b1);
 x^=x>>>15;x=Math.imul(x,0x2c1b3c6d);x^=x>>>12;x=Math.imul(x,0x297a2d39);x^=x>>>15;return(x>>>0)/4294967296};
/* Euclidean rhythm: spreads h hits as evenly as possible over n steps, starting r steps in */
const euc=(p,n,h,r)=>h>0&&(((p+r)%n)*h)%n<h;
/* purposes for hs, so each kind of choice draws from its own stream */
const H_PHR=15,H_MUT=1,H_NEW=2,H_CH=3,H_VEL=4,H_DRIFT=5,H_RAT=6,H_RATN=7,H_FREE=8,H_INIT=9,H_MORPH=10,H_MOVE=11,H_FAV=12,H_FAV2=13,H_FILL=14;
/* pattern pads, as bits of pp */
const PP_FILL=1,PP_SQ=2,PP_HALF=4,PP_DOUBLE=8,PP_DROP=16,PP_HOLD=32,PP_BRK=64,PP_OCT=128; /* Squelch and Break took the places of LCRain's Strum and Cascade */
/* Octave up's intervals as log2 of the frequency ratio; Strum's repeats and Cascade's steps in beats (0 is once, -1 a bar) */
const OUP=[7/12,1,19/12,2],SREP=[0,-1,2,1,.5],CSTEP=[.5,1/3,.25,1/6,.125];
/* the Tine's three modes, as a free-clamped bar vibrates, each dying away faster than the one below */
const TR=[1,6.27,17.55],TD=[1,.22,.07];
/* sixty decibels down in t seconds, per sample */
const fall=t=>Math.pow(10,-3/(Math.max(.002,t)*SR));
/* ---- drums: a voice whose Instrument is a drum plays one of these instead of a pluck. Like the analog machines,
   every drum is built from the same few parts: a body tone that falls in pitch, a second tone, noise through a
   filter (in bursts for a clap), six square waves through a filter for metal, and a click. A machine is a set of
   values for those parts, and the Sound knob blends the values of five of them (808, 909, 606, 707 and Crushed),
   so a kick can sit anywhere between an 808 and a 909. Times are how long each part takes to fall 60 dB ---- */
const DK=['','kick','snare','clap','ch','oh','tom','rim','bell','acid','conga','clave','shaker','crash','ride','stab'],AK=9,SK=15; /* AK and SK: the Instrument numbers of the acid line and the chord stab */
/* the 808's six square oscillators for cymbals and hats, and its two for the cowbell */
const METAL=[205.3,304.4,369.6,522.7,540,800],BELL=[540,800];
/* parts, by name: f0 start pitch and f1 end pitch (Hz), ps pitch fall (s), ta body time, aa body level, fb second tone (Hz), tb its time,
   ab its level, nf noise filter (Hz), nq its q, nh how much of it is high-pass rather than band-pass, tn noise time, an noise level,
   nb clap bursts, mf metal filter (Hz), mq its q, mh high-pass share, ms metal pitch, tm metal time, am metal level, ac click level,
   cf click brightness, sat drive, cr crush. Pitches and filters blend on a log scale */
const DPK=['f0','f1','ps','ta','aa','fb','tb','ab','nf','nq','nh','tn','an','nb','mf','mq','mh','ms','tm','am','ac','cf','sat','cr'],DLOG=new Set(['f0','f1','fb','nf','mf','ms']);
const DZ={f0:100,f1:100,ps:.01,ta:.1,aa:0,fb:200,tb:.1,ab:0,nf:3000,nq:.7,nh:0,tn:.1,an:0,nb:0,mf:8000,mq:.8,mh:.6,ms:1,tm:.1,am:0,ac:0,cf:.5,sat:0,cr:0};
const dm=(...a)=>a.map(o=>({...DZ,...o}));
const DM={
 kick:dm({f0:160,f1:49,ps:.02,ta:1.3,aa:1,ac:.12,cf:.2,sat:.05},{f0:320,f1:53,ps:.028,ta:.65,aa:1,an:.1,nf:3000,nh:1,tn:.03,ac:.55,cf:.65,sat:.35},
  {f0:210,f1:62,ps:.014,ta:.35,aa:1,ac:.25,cf:.4,sat:.1},{f0:230,f1:56,ps:.022,ta:.5,aa:1,ac:.45,cf:.5,sat:.2}),
 snare:dm({f0:238,f1:238,ta:.18,aa:.55,fb:476,tb:.1,ab:.35,nf:6000,nq:.6,nh:.7,tn:.22,an:.55,ac:.1},
  {f0:270,f1:190,ps:.02,ta:.15,aa:.6,fb:340,tb:.1,ab:.3,nf:5000,nq:.5,nh:.9,tn:.3,an:.75,ac:.3,cf:.5,sat:.2},
  {f0:330,f1:310,ta:.08,aa:.4,fb:640,tb:.06,ab:.25,nf:8000,nq:.6,nh:.8,tn:.14,an:.75,ac:.15},
  {f0:225,f1:200,ps:.015,ta:.14,aa:.5,fb:420,tb:.08,ab:.3,nf:7000,nq:.5,nh:.8,tn:.25,an:.7,ac:.3,sat:.1}),
 clap:dm({nf:1100,nq:2.2,tn:.35,an:1.3,nb:4},{nf:1300,nq:1.6,nh:.1,tn:.45,an:1.3,nb:4,sat:.15},{nf:1500,nq:2,nh:.2,tn:.25,an:1.2,nb:3},{nf:1200,nq:1.8,nh:.1,tn:.5,an:1.3,nb:3}),
 ch:dm({mf:8000,ms:1,tm:.07,am:.9,nf:9000,nh:1,tn:.05,an:.3},{mf:9000,ms:1.35,tm:.09,am:.5,nf:8000,nq:.6,nh:1,tn:.08,an:.9},
  {mf:9500,ms:1.15,tm:.05,am:.9,nf:10000,nh:1,tn:.04,an:.25},{mf:10000,ms:1.5,tm:.08,am:.4,nf:9000,nh:1,tn:.07,an:1}),
 oh:dm({mf:8000,ms:1,tm:.5,am:.8,nf:9000,nh:1,tn:.35,an:.3},{mf:9000,ms:1.35,tm:.7,am:.45,nf:8000,nq:.6,nh:1,tn:.6,an:.85},
  {mf:9500,ms:1.15,tm:.3,am:.8,nf:10000,nh:1,tn:.25,an:.25},{mf:10000,ms:1.5,tm:.6,am:.35,nf:9000,nh:1,tn:.5,an:.95}),
 tom:dm({f0:150,f1:110,ps:.12,ta:.6,aa:1,nf:2000,nq:.5,tn:.05,an:.05},{f0:220,f1:120,ps:.06,ta:.45,aa:1,nf:3000,nq:.5,nh:.5,tn:.1,an:.15,ac:.2},
  {f0:180,f1:140,ps:.05,ta:.3,aa:.9},{f0:190,f1:125,ps:.07,ta:.4,aa:1,ac:.2}),
 rim:dm({f0:1700,f1:1650,ps:.005,ta:.04,aa:.6,fb:460,tb:.03,ab:.5,ac:.4,cf:.3},{f0:1100,f1:1000,ps:.005,ta:.03,aa:.5,fb:520,tb:.025,ab:.4,nf:4000,nq:1,nh:.5,tn:.02,an:.4,ac:.5},
  {f0:1900,f1:1850,ps:.005,ta:.035,aa:.6,fb:500,tb:.03,ab:.45,ac:.4,cf:.35},{f0:1300,f1:1250,ps:.005,ta:.035,aa:.55,fb:600,tb:.03,ab:.45,ac:.5}),
 bell:dm({mf:2600,mq:2.5,mh:0,tm:.35,am:1.1},{mf:3000,mq:2.2,mh:0,ms:1.05,tm:.3,am:1.1},{mf:2800,mq:2.5,mh:0,ms:1.1,tm:.25,am:1.1},{mf:3200,mq:2,mh:0,tm:.4,am:1,nf:4000,nq:1,tn:.05,an:.1})};
/* the sampled machines: a 626 and a LinnDrum for each drum above, a little crushed, as their 12-bit and 8-bit samples were */
const DM2={
 kick:dm({f0:200,f1:58,ps:.02,ta:.45,aa:1,ac:.4,cf:.55,sat:.15,cr:.2},{f0:150,f1:56,ps:.018,ta:.4,aa:1,an:.08,nf:1500,tn:.04,ac:.35,cf:.35,sat:.2,cr:.35}),
 snare:dm({f0:230,f1:210,ta:.12,aa:.5,fb:450,tb:.08,ab:.3,nf:7500,nq:.5,nh:.85,tn:.22,an:.8,ac:.3,cr:.2},{f0:190,f1:175,ps:.012,ta:.18,aa:.6,fb:330,tb:.1,ab:.3,nf:4500,nq:.6,nh:.6,tn:.28,an:.85,ac:.25,sat:.15,cr:.35}),
 clap:dm({nf:1400,nq:1.8,nh:.15,tn:.35,an:1.3,nb:3,cr:.2},{nf:1000,nq:1.5,nh:.1,tn:.32,an:1.35,nb:4,cr:.35}),
 ch:dm({mf:10500,ms:1.4,tm:.06,am:.35,nf:9500,nh:1,tn:.06,an:.9,cr:.2},{mf:9000,ms:1.6,tm:.05,am:.3,nf:8000,nq:.8,nh:1,tn:.07,an:1,cr:.35}),
 oh:dm({mf:10500,ms:1.4,tm:.45,am:.35,nf:9500,nh:1,tn:.4,an:.85,cr:.2},{mf:9000,ms:1.6,tm:.4,am:.3,nf:8000,nq:.8,nh:1,tn:.45,an:.95,cr:.35}),
 tom:dm({f0:200,f1:135,ps:.06,ta:.35,aa:1,ac:.25,cr:.2},{f0:170,f1:115,ps:.08,ta:.45,aa:1,an:.1,nf:2500,nq:.6,tn:.06,ac:.2,cr:.35}),
 rim:dm({f0:1400,f1:1350,ps:.005,ta:.03,aa:.55,fb:560,tb:.03,ab:.45,ac:.5,cr:.2},{f0:1500,f1:1450,ps:.005,ta:.035,aa:.55,fb:480,tb:.03,ab:.5,ac:.45,cr:.35}),
 bell:dm({mf:3100,mq:2.2,mh:0,ms:1.05,tm:.35,am:1,cr:.2},{mf:2900,mq:2.4,mh:0,ms:.98,tm:.45,am:1.05,cr:.35})};
/* the 727's kind of percussion, for every machine: 808, 909, 606, 707, 626, LinnDrum */
Object.assign(DM2,{
 conga:dm({f0:400,f1:370,ps:.01,ta:.25,aa:.9,ac:.15,cf:.3},{f0:420,f1:350,ps:.015,ta:.22,aa:.9,ac:.25},{f0:450,f1:400,ps:.01,ta:.15,aa:.85,ac:.2},
  {f0:380,f1:330,ps:.02,ta:.3,aa:.9,fb:660,tb:.05,ab:.15,ac:.3},{f0:360,f1:320,ps:.02,ta:.3,aa:.9,fb:640,tb:.05,ab:.15,ac:.35,cf:.55,cr:.2},{f0:340,f1:300,ps:.02,ta:.32,aa:.9,fb:610,tb:.05,ab:.18,ac:.3,cf:.45,cr:.35}),
 clave:dm({f0:2500,f1:2500,ta:.06,aa:.8,ac:.1},{f0:2400,f1:2400,ta:.05,aa:.8,ac:.2},{f0:2600,f1:2600,ta:.05,aa:.8},
  {f0:2300,f1:2300,ta:.07,aa:.75,fb:4600,tb:.03,ab:.2,ac:.2},{f0:2200,f1:2200,ta:.07,aa:.75,fb:4400,tb:.03,ab:.2,ac:.25,cr:.2},{f0:2000,f1:2000,ta:.08,aa:.75,fb:5000,tb:.03,ab:.15,ac:.2,cr:.35}),
 shaker:dm({nf:9000,nh:1,tn:.06,an:.9},{nf:8000,nh:1,tn:.07,an:.9},{nf:10000,nh:1,tn:.05,an:.9},{nf:7000,nq:1.2,nh:.5,tn:.09,an:1},{nf:7500,nq:1.1,nh:.5,tn:.1,an:1,cr:.2},{nf:6500,nq:1,nh:.4,tn:.12,an:1.05,cr:.35}),
 crash:dm({mf:7000,tm:1.6,am:.7,nf:7000,nh:1,tn:1.4,an:.5},{mf:8000,ms:1.45,tm:1.8,am:.35,nf:6000,nq:.6,nh:1,tn:1.8,an:.8},{mf:8500,ms:1.2,tm:1,am:.6,nf:9000,nh:1,tn:.9,an:.4},
  {mf:7500,ms:1.55,tm:1.6,am:.3,nf:6500,nh:1,tn:1.6,an:.85},{mf:8000,ms:1.5,tm:1.5,am:.3,nf:7000,nh:1,tn:1.5,an:.8,cr:.2},{mf:7000,ms:1.7,tm:1.8,am:.3,nf:6000,nq:.7,nh:1,tn:1.8,an:.85,cr:.35}),
 ride:dm({mf:5000,mq:1.5,mh:.3,ms:1.6,tm:1.2,am:.8,nf:9000,nh:1,tn:.6,an:.2},{mf:6000,mq:1.4,mh:.3,ms:1.9,tm:1.4,am:.55,nf:8000,nh:1,tn:.9,an:.4},{mf:6500,mq:1.4,mh:.4,ms:1.7,tm:.9,am:.7,nf:9000,nh:1,tn:.5,an:.2},
  {mf:5500,mq:1.5,mh:.3,ms:2.1,tm:1.3,am:.5,nf:8000,nh:1,tn:.8,an:.45},{mf:5500,mq:1.5,mh:.3,ms:2,tm:1.2,am:.5,nf:8000,nh:1,tn:.8,an:.45,cr:.2},{mf:5000,mq:1.6,mh:.3,ms:2.2,tm:1.3,am:.5,nf:7000,nh:1,tn:.9,an:.45,cr:.35})});
/* machines in the order the Sound knob sweeps them: 808, 909, 606, 707, 626, LinnDrum, Crushed (a 909 through a bit crusher) */
for(const k of Object.keys(DM2)){const a=DM[k]?[...DM[k],...DM2[k]]:DM2[k];DM[k]=[...a,{...a[1],sat:a[1].sat+.25,cr:1}]}
/* and an eighth, Hard, for hard techno: a long, heavily driven kick with a hard click, a crunchy clap and snare, tight hats.
   The kick's Rumble knob adds the rolling, distorted low tail between kicks */
const HARD={kick:{f0:300,f1:48,ps:.045,ta:.75,aa:1.1,an:.12,nf:2500,nh:1,tn:.02,ac:.75,cf:.6,sat:1.3},
 snare:{f0:210,f1:180,ps:.02,ta:.12,aa:.6,fb:400,tb:.06,ab:.2,nf:4000,nq:.6,nh:.7,tn:.22,an:.9,ac:.35,cf:.6,sat:.6},
 clap:{nf:1500,nq:1.3,nh:.15,tn:.3,an:1.4,nb:3,sat:.6},ch:{mf:11000,ms:1.4,tm:.035,am:.5,nf:10000,nh:1,tn:.035,an:1,sat:.3},
 oh:{mf:10000,ms:1.4,tm:.3,am:.45,nf:9000,nh:1,tn:.28,an:1,sat:.35}};
for(const k of Object.keys(DM))DM[k].push(HARD[k]?{...DZ,...HARD[k]}:{...DM[k][1],sat:DM[k][1].sat+.4});
const NM=8,mweights=x=>{const p=cl(x,0,1)*(NM-1),i=Math.min(NM-2,Math.floor(p)),f=p-i,w=new Array(NM).fill(0);w[i]=Math.cos(f*Math.PI/2);w[i+1]=Math.sin(f*Math.PI/2);return w};
/* General MIDI drum notes, for the MIDI file */
const GM=[0,36,38,39,42,46,45,37,56,0,63,75,70,49,51,0];
/* the values of drum kind dk for machine weights w (one for each machine, any scale) */
const dblend=(dk,w)=>{const T=DM[DK[dk]],s=w.reduce((a,b)=>a+b,0)||1,o={};
 for(const k of DPK){let x=0;if(DLOG.has(k)){for(let j=0;j<NM;j++)x+=w[j]/s*Math.log(T[j][k]);o[k]=Math.exp(x)}else{for(let j=0;j<NM;j++)x+=w[j]/s*T[j][k];o[k]=x}}return o};
/* the acid lines' distortion types, after the filter: Tube (lopsided and warm), Fuzz (squared off), Rat (highs pushed into a hard
   clip), Fold (the wave folded back on itself), Rectify (an octave up, gnarly) and Crush (fewer bits and samples). Drive sets how
   much, Character the tone after it, from dark to bright */
const mkDist=(t,drv,ch)=>{const g=1+drv*drv*40,kt=1-Math.exp(-2*Math.PI*1200*Math.pow(2,ch*3.3)/SR),k1=1-Math.exp(-2*Math.PI*900/SR),t25=th(.25),
  q=Math.pow(2,Math.round(11-8*drv)),cs=1+Math.round(drv*drv*14),mx=Math.min(1,.15+drv*2);
 return (x,d)=>{let y;
  if(t===1)y=(th(x*g*.5+.25)-t25)*1.4/(1+g*.015);
  else if(t===2){const z=x*g*3;y=z/(Math.abs(z)+.25)*.7}
  else if(t===3){d[0]+=(x-d[0])*k1;const z=(x+(x-d[0])*2)*g;y=(z>1?1:z<-1?-1:z)*.7}
  else if(t===4)y=Math.sin(x*(1.2+drv*10)*1.5708)*1.15;
  else if(t===5){const z=x*g;y=th(.7*z+.9*Math.abs(z))*1.2;d[2]+=(y-d[2])*.002;y=(y-d[2])*1.8}
  else{if(++d[3]>=cs){d[3]=0;d[0]=Math.round(th(x*(1+drv*3))*q)/q}y=d[0]}
  d[1]+=(y-d[1])*kt;return x*(1-mx)+d[1]*mx}};
/* Bass and Treble: shelves at 150 Hz and 2.5 kHz, up to 12 dB each way */
const eqc=(bs,tr)=>[Math.pow(10,bs/20)-1,Math.pow(10,tr/20)-1,1-Math.exp(-2*Math.PI*150/SR),1-Math.exp(-2*Math.PI*2500/SR)],
 eqs=(x,e,c)=>{if(!c[0]&&!c[1])return x;e[0]+=(x-e[0])*c[2];e[1]+=(x-e[1])*c[3];return x+c[0]*e[0]+c[1]*(x-e[1])};
/* coefficients of a state-variable filter at fc with damping k */
const svf=(fc,q)=>{const g=Math.tan(Math.PI*Math.min(fc,SR*.45)/SR),k=1/Math.max(.3,q),a1=1/(1+g*(g+k));return[a1,g*a1,g*g*a1,k]};
const newNote=()=>({on:0,dk:0,dd:null,age:0,vel:0,f:0,wS:0,wT:0,wG:0,wA:0,wB:0,gl:1,gr:1,
 /* string */ buf:new Float32Array(BL),w:0,n:0,a:0,ax:0,ay:0,s:.25,g:1,
 /* tine: for each mode its coefficient, its decay squared and its last two values; then the click */ tm:new Float64Array(12),tn:0,ck:0,ckk:1,ca:0,cf:.5,cz:0,
 /* glass */ gp:0,gp2:0,gm:0,gd:0,gd2:0,gmd:0,ge:0,gek:1,gi:0,gik:1,
 /* analog */ p1:0,p2:0,d1:0,d2:0,env:0,dk:1,fe:0,fk:1,c1:0,c2:0,a1:0,a2:0,a3:0,top:0,
 /* broken */ bb:new Float32Array(BL),bw:0,bn:0,ba:0,bax:0,bay:0,bs:.3,bg:1,bq:64,bds:1,bc:0,bh:0,bgs:1,bgt:1,
 /* sub and pick noise */ sp:0,sd:0,se:0,sek:1,ne:0,nek:1,nz:0});
const newDrone=i=>({env:0,lf:null,lp:Math.random(),r0:Math.random()*2-1,r1:Math.random()*2-1,m:0,pu:new Float64Array(8).map(Math.random),wa:new Float64Array(3).map(Math.random),lu:new Float64Array(6).map(Math.random),da:new Float64Array(3),sub:0,fm:0,last:0,w:new Float64Array(7),gl:0,gr:0,lz:0,rz:0,n1:0,n2:0,f:new Float64Array(8),seed:i*7.31,dc:[0,0],am:new Float32Array(N),lz3:[1+i,2,20+i],chao:0,bm:1,bg:1,bgs:1,b1:0,b2:0,y1:0,y2:0});
class Acid extends AudioWorkletProcessor{
 constructor(){super();
  this.tg=null;this.c=null;this.lf=new Float32Array(8);this.on=new Uint8Array(8);this.H=null;this.Hf=null;this.tf=null;this.mp=1;this.sym=null;
  this.gate=0;this.gateOn=0;this.beat=0;this.bps=1;this.ext=null;this.bend=0;this.bendT=0;this.man=0;this.mr=.5;this.mrc=0;this.fx=0;this.mmode=0;this.time=Math.random()*500;this.org=0;
  /* pattern pads: which are held, the grid stretch, Octave up now and smoothed, each voice's Drop level, and when Strum and Cascade go again */
  this.pp=0;this.sq=0;this.tm=1;this.oupT=0;this.oup=0;this.dg=new Float32Array(8).fill(1);this.dgT=new Float32Array(8).fill(1);this.sdir=1;this.strumNext=0;this.cascEnd=0;
  /* per voice: drone state, pattern state, notes, the shaping filters, its stereo output and its peak */
  this.dv=R_(8).map(newDrone);
  this.pv=R_(8).map(()=>({n:0,nb:0,q:[],u:new Float32Array(MAXS),uf:new Float32Array(MAXS),seed:-1,sf:-1,m:0,lp:Math.random(),r0:0,r1:0,lz3:[1,2,20],chao:0,
   /* for the step ring on the page: the pattern last played, the step it is on, and the step of the last note that sounded */st:8,h:0,r:0,pos:-1,lit:-1,litc:0,mk:-1}));
  /* per voice, the acid line: oscillator phase, pitch now and gliding to, gate left (samples), amp, filter and accent envelopes, whether the
     last note slides into the next, and the filter's four stages */
  this.av=R_(8).map(()=>({ph:0,lf:0,tlf:0,gate:0,amp:0,fe:0,ae:0,acc:0,tie:0,kf:1,sl:0,y:new Float64Array(4),g:0,c:0,ph2:0,t1:0,t2:0,uph:Float64Array.from(R_(7),()=>Math.random()),phb:0,yR:new Float64Array(4),dL:new Float64Array(4),dR:new Float64Array(4),env:0,fa:1,xL:new Float64Array(4),xR:new Float64Array(4),eL:new Float64Array(2),eR:new Float64Array(2)}));
  /* each stab voice's chord: up to 6 notes, each two detuned oscillators (L and R), and its own filter per side */
  this.sv=R_(8).map(()=>({n:0,lf:new Float64Array(6),gn:new Float64Array(6),ph:new Float64Array(24),amp:0,tl:0,att:0,vel:0,gate:0,fe:0,ne:0,pe:0,acc:0,yL:new Float64Array(4),yR:new Float64Array(4),g:0,c:0}));
  this.notes=R_(8).map(()=>R_(NP).map(newNote));this.bz=R_(8).map(()=>new Float64Array(8));this.rum=R_(8).map(()=>({b:new Float32Array(8192),w:0,a:[new Float32Array(2048),new Float32Array(2048)],ai:[0,0],lp:0,l1:0,l2:0,e:0}));this.dc=R_(8).map(()=>new Float64Array(4));
  this.out=R_(8).map(()=>new Float32Array(N));this.pk=new Float32Array(8);this.bus=new Float64Array(8);this.quiet=new Uint8Array(8);
  this.pa=new Float32Array(N);this.pb=new Float32Array(N);this.vL=new Float32Array(N);this.vR=new Float32Array(N);
  this.L=new Float32Array(N);this.R=new Float32Array(N);this.F=new Float32Array(N);this.A=new Float32Array(N);this.B=new Float32Array(N);
  this.seed=0x9e3779b9;
  /* the mix: dry (m) and sent to the delay and reverb (s); I is the same pair going through the glitch effects */
  this.mL=new Float32Array(N);this.mR=new Float32Array(N);this.sL=new Float32Array(N);this.sR=new Float32Array(N);this.I=R_(4).map(()=>new Float32Array(N));
  this.stem=0;this.vs=R_(16).map(()=>new Float32Array(N));this.vo=R_(16).map(()=>new Float32Array(N));
  this.initGlitch();this.pe=new Float64Array(8);this.csh=[0,0];this.ccnt=0;
  /* the delay holds up to six seconds, enough for a bar at 40 BPM */
  this.dn=pow2(6*SR);this.dL=new Float32Array(this.dn);this.dR=new Float32Array(this.dn);this.dw=0;this.dd=0;this.dz=[0,0];this.dh=[0,0];
  this.rn=pow2(.26*SR);this.rb=LEN.map(()=>new Float32Array(this.rn));this.rd=new Float64Array(8);this.rz=new Float64Array(8);this.rw=0;this.x=new Float64Array(8);
  this.pn=pow2(.3*SR);this.pL=new Float32Array(this.pn);this.pR=new Float32Array(this.pn);this.pd=0;this.rdc=[0,0];
  this.sb=new Float32Array(16384);this.sg=0;this.sz=0;this.fr=0;this.ms=new Float64Array(8);this.hp=new Float64Array(4);
  /* sympathetic strings: up to twelve, each a delay line one period long that rings when the mix passes through its note */
  this.yn=pow2(SR/40+4);this.yb=new Float32Array(12*this.yn);this.yd=new Int32Array(12);this.yf=new Float32Array(12);this.yg=new Float32Array(12);this.yz=new Float32Array(12);this.yc=0;this.yw=0;this.yE=0;
  this.rec=null;this.sr_=null;this.su=null;this.rp=0;this.cnt=0;
  this.port.onmessage=e=>this.msg(e.data)}
 msg(m){
  if(m.p){if(!this.tg)this.c=Float64Array.from(m.p);this.tg=m.p;this.lf=m.lf;this.on=m.on;this.tf=m.tf||null;this.mp=m.mp==null?1:m.mp}
  if(m.H){this.H=m.H;this.Hf=m.Hf||null}
  if(m.ed)this.setEd(m.ed);if(m.cap!=null)this.capture(m.cap);
  if(m.gate!=null)this.gateOn=m.gate;if(m.man!=null)this.man=m.man;if(m.mr!=null){if(m.mr!==this.mr)this.mrc=1;this.mr=m.mr}if(m.fx!=null)this.fx=m.fx;if(m.pp!=null)this.pads(m.pp);if(m.bend!=null)this.bendT=m.bend;
  if(m.clk!==undefined){this.ext=m.clk;if(m.clk){const d=m.clk.beat-this.beat;this.beat+=Math.abs(d)>.5?d:d*.3}}
  if(m.reset)this.reset(m.org);
  if(m.stems!=null&&!this.rec)this.setStems(m.stems);
  if(m.rec===1){this.newRec();this.mlog={b0:this.beat,n:[],t:[],bpm:0};this.dn=new Int16Array(8).fill(-1);this.db=new Float64Array(8)}
  if(m.rec===0&&this.rec){const n=this.rp*2;for(let i=0;i<8;i++)this.droneNote(i,-1);this.port.postMessage({chunk:this.rec.slice(0,n),stems:this.sr_&&this.sr_.map((b,i)=>this.su[i]?b.slice(0,n):null),end:1,mid:this.mlog});this.rec=this.sr_=this.mlog=null}}
 /* ---- steps written by hand: a drum's as a groove string, an acid line's as one entry per step (null for a rest)
    of semitones from the voice's note (n), accent (a) and slide (s). A voice with steps plays them as written ---- */
 setEd(a){if(this.eds&&a.every((s,i)=>s===this.eds[i]))return;this.eds=a;
  this.edp=a.map(s=>!s?null:/^[Xxg.]+$/.test(s)?{d:s}:{a:s.split(',').map(t=>t==='.'?null:{n:cl(parseInt(t)||0,-48,48),a:t.includes('a'),s:t.includes('s')})})}
 estep(p,pos){const x=p.ea[pos];return x?{g:true,a:x.a,s:x.s,o:0,n:x.n}:{g:false}}
 /* sends the page voice i's pattern as it plays now, written out as steps, for editing by hand */
 capture(i){const v=this.pv[i],p=this.pat(i,v,false);let s;
  if(p.ac){const a=[];for(let k=0;k<p.st;k++){const x=p.ea?this.estep(p,k):this.astep(i,p,k,0);if(!x.g){a.push('.');continue}
    const n=p.ea?x.n:cl(Math.round((this.pitchOf(i,this.H,p,k,k,this.beat)+x.o-this.lf[i])*12),-48,48);a.push(`${n}${x.a?'a':''}${x.s?'s':''}`)}s=a.join(',')}
  else{const chg=this.P(i,'change');s='';for(let k=0;k<p.st;k++){const t=p.tp?this.tstep(p,k,p.lock?0:chg,0):euc(k,p.st,p.h,p.r)?(k===0?1:.78):0;s+=t>=1?'X':t>.6?'x':t>0?'g':'.'}}
  this.port.postMessage({capd:{i,ed:s}})}
 /* ---- the notes as MIDI, logged while recording: [voice, start beat from the start of the take, note, velocity, length in beats] ---- */
 midiOf(lp){return Math.round(69+12*(lp+this.oupT-Math.log2(440)))}
 /* a drone voice's held note: closes the one sounding and starts n (-1 for none) */
 droneNote(i,n){const L=this.mlog;if(!L||n===this.dn[i])return;const b=this.beat-L.b0;if(this.dn[i]>=0)L.n.push([i,this.db[i],this.dn[i],.8,Math.max(.01,b-this.db[i])]);this.dn[i]=n;this.db[i]=b}
 newRec(){this.rec=new Float32Array(REC);this.sr_=this.stem?R_(9).map(()=>new Float32Array(REC)):null;this.su=new Uint8Array(9);this.rp=0}
 /* for separate files, each voice gets its own pair of glitch channels (4 to 19), so it breaks up exactly as it does in the mix */
 setStems(on){this.stem=on?1:0;this.gb.length=4;this.go.length=2;if(on){for(let i=0;i<16;i++){this.gb.push(new Float32Array(this.gn));this.go.push(new Float32Array(this.gn))}}}
 /* shared settings, smoothed: G('tempo') */
 G(k){return this.c[8*NV+GI[k]]}
 /* one voice's settings, smoothed: P(i,'level') */
 P(i,k){return this.c[i*NV+VI[k]]}
 /* a shared setting as set, for the ones that pick from a list */
 GT(k){return this.tg[8*NV+GI[k]]}
 /* one voice's settings as set, for the ones that count steps */
 T(i,k){return this.tg[i*NV+VI[k]]}
 rnd(){let x=this.seed;x^=x<<13;x^=x>>>17;x^=x<<5;this.seed=x>>>0;return this.seed/4294967296*2-1}
 /* ---- pluck voices ---- */
 /* starts note o on voice i: lp is its pitch as log2 of the frequency, v the velocity, m the voice's modulation now */
 pluck(o,i,lp,v,m){const dk=Math.round(this.T(i,'kind'));if(dk>0&&dk!==AK&&dk!==SK)return this.drum(o,i,dk,v);o.dk=0;
  const P=k=>this.P(i,k),dr=P('drift')*this.G('gdrift')*16*(Math.random()*2-1);
  const f=cl(Math.pow(2,lp+this.oupT+(P('fine')+this.bend*200+dr+m*P('mPitch')*100)/1200),FMIN,SR*.3);
  const tone=cl(P('timbre')+m*P('mTimbre')*.5,0,1),dec=Math.max(.02,P('sdec')),pick=P('pick'),h=cl(pick*.6+v*.4,0,1),q=x=>x<.002?0:x;
  o.on=1;o.age=0;o.vel=v;o.f=f;o.wS=q(P('pure'));o.wT=q(P('warm'));o.wG=q(P('lush'));o.wA=q(P('dark'));o.wB=q(P('broken'));
  /* Spread places each note a little differently */
  const pn=cl((Math.random()*2-1)*P('spread'),-1,1),an=(pn+1)*Math.PI/4;o.gl=Math.cos(an)*1.414;o.gr=Math.sin(an)*1.414;
  if(o.wS){/* the string: a delay line one period long, filled with a burst of filtered noise. Tone sets how much
    each trip round the loop dulls it, Decay how fast it fades, and Pick where along the string it is plucked */
   const s=.04+.46*(1-tone)*(1-tone),p=SR/f-s,n=Math.floor(p-.1),fr=p-n;o.n=n;o.s=s;o.a=(1-fr)/(1+fr);o.ax=o.ay=0;
   o.g=Math.pow(10,-3/(dec*f));const b=.08+.9*cl(tone*.5+v*.3+pick*.2,0,1);let e=0,mm=0;const B=o.buf,w0=o.w;
   for(let k=0;k<n;k++){e+=(this.rnd()-e)*b;B[(w0-n+k)&BM]=e}
   /* plucking at a point takes away the overtones that have a still point there */
   const pp=Math.max(1,Math.round(n*(.5-.46*h)));for(let k=n-1;k>=pp;k--){const j=(w0-n+k)&BM;B[j]-=B[(w0-n+k-pp)&BM]*.9}
   for(let k=0;k<n;k++)mm+=B[(w0-n+k)&BM];mm/=n;const amp=v*(1.1-.5*b);for(let k=0;k<n;k++){const j=(w0-n+k)&BM;B[j]=(B[j]-mm)*amp}}
  if(o.wT){/* the tine: three decaying sines, harder strikes bringing out the upper modes, and a short click */
   const t=o.tm,hd=cl(h*.7+tone*.4,0,1),A=[1,.5*hd,.25*hd*hd];o.tn=0;
   for(let j=0;j<3;j++){const fj=f*TR[j];if(fj>SR*.45)break;const w=2*Math.PI*fj/SR,r=fall(dec*TD[j]),q4=o.tn*4;t[q4]=2*r*Math.cos(w);t[q4+1]=r*r;t[q4+2]=0;t[q4+3]=-A[j]*.55*v*Math.sin(w)/r;o.tn++}
   o.ck=1;o.ckk=fall(.004+.004*(1-hd));o.ca=.35*v*hd;o.cf=.15+.75*tone;o.cz=0}
  if(o.wG){/* glass: a carrier and a slightly detuned twin, both moved by a modulator 3.5 times higher whose depth dies away first */
   const r=f*3.5<SR*.4?3.5:1.5;o.gp=o.gp2=o.gm=0;o.gd=f/SR;o.gd2=f*1.0031/SR;o.gmd=f*r/SR;o.ge=v*.55;o.gek=fall(dec);o.gi=.3+4*cl(h*.6+tone*.5,0,1);o.gik=fall(dec*.22)}
  if(o.wA){/* the analog pluck: two saws a little apart plus a square, through a resonant filter that snaps shut */
   const det=Math.pow(2,P('detune')/1200);o.d1=f/SR;o.d2=f*det/SR;o.p1=Math.random();o.p2=Math.random();o.env=0;o.c1=o.c2=0;
   o.adk=fall(dec);o.fe=1;o.fk=fall(Math.max(.015,dec*.35));o.top=150*Math.pow(80,tone)*(.4+.6*v)*(.4+1.2*pick)*Math.pow(2,m*P('mCut')*3)}
  if(o.wB){/* broken: a string that jumps pitch, detunes, gets crushed and keeps cutting out, with noise smeared into its loop */
   const jm=Math.random()<.25?[.5,2,1.5,.97,1.06][Math.random()*5|0]:1,fb=cl(f*jm*Math.pow(2,(Math.random()*2-1)*.6/12),FMIN,SR*.3);
   const s=.2+.3*(1-tone),p=SR/fb-s,n=Math.floor(p-.1),fr=p-n;o.bn=n;o.bs=s;o.ba=(1-fr)/(1+fr);o.bax=o.bay=0;o.bg=Math.pow(10,-3/(dec*.7*fb));
   const B=o.bb,w0=o.bw;let mm=0;for(let k=0;k<n;k++){const x=this.rnd();B[(w0-n+k)&BM]=x;mm+=x}mm/=n;for(let k=0;k<n;k++){const j=(w0-n+k)&BM;B[j]=(B[j]-mm)*v*.9}
   const cr=cl(.35+.5*pick,0,1);o.bq=Math.pow(2,2+6*(1-cr));o.bds=1+Math.round(cr*cr*14);o.bc=0;o.bh=0;o.bgt=Math.random()<.18?.06:1;o.bgs=o.bgt}
  /* Sub, a sine an octave down, and Noise, a short scrape at the start */
  const sb=P('sub'),nz=P('noise');o.sp=0;o.sd=f*.5/SR;o.se=sb>.002?sb*v*.6:0;o.sek=fall(dec);o.ne=nz>.002?nz*v*.5:0;o.nek=fall(.025+.06*(1-pick));o.nz=0}
 /* ---- the acid line: one oscillator, saw or square or between (Sound), into a four-pole ladder filter that the
    oscillator drives into saturation. Each note opens the filter by Env mod and lets it close over Decay. An accent
    plays louder, opens the filter further and closes it faster, and accents close together build up, like the
    accent circuit they come from. A note that slides keeps the gate open and glides into the next note's pitch
    instead of starting again. Drive, after this, is the distortion pedal ---- */
 acid(i,hits,a,b,m){const eng=Math.round(this.P(i,'aeng'));if(eng>0)return this.acidK(i,hits,a,b,m,eng);
  const V=this.av[i],P=k=>this.P(i,k),y=V.y,tu=P('tune')/12+(P('fine')+this.bend*200)/1200+this.oupT;
  const sq=this.sq,wv=cl(P('character'),0,1),cut=P('cut')*Math.pow(2,sq*this.G('xsq')*2.5),res=P('res')*.68,sqz=cl(P('sqz')+sq*this.G('xsqr')*.6,0,1),em=P('envm')+sq*this.G('xsq')*.4,dec=Math.max(.05,P('sdec'))*(1+sq*.6),acA=P('accent'),mc=Math.pow(2,m*P('mCut')*3);
  /* two resonances: Resonance is a steady peak that never quite rings on its own, and Squelch is resonance that rides the
     filter envelope and the accents, the 303's wow, so it peaks as each note opens and is gone once the filter closes */
  const kd=fall(dec),kda=fall(Math.max(.03,P('adec'))*(1+sq*.6)),kg=1-Math.exp(-1/(.05*SR)),ka=1-Math.exp(-1/(.003*SR)),kr=Math.exp(-1/(.01*SR)),kas=Math.exp(-1/(.25*SR));
  /* the extra 303 controls: where the filter can close to, the filter envelope's attack, how long accents take to close and how far
     they sweep, how much of each step the note holds, a tone stage after the filter, and a choice of distortion */
  const clo=P('cutlo'),ea=P('eatk'),kat=ea<.0006?1:1-Math.exp(-1/(ea*SR)),asw=P('asw'),gt=P('gate'),dty=Math.round(P('dtyp')),EQ=eqc(P('bass'),P('treb')),AD=dty?mkDist(dty,P('drive'),P('dchar')):null;
  const drv=P('drive'),og=1+drv*7,ogn=1/th(og),fg=1.15*(1+drv*2.2),pg=1+drv*drv*30,th3=th(.3),kt=1-Math.exp(-2*Math.PI*(5000+(1-drv)*6000)/SR);
  let hi=0,g=V.g,c=V.c,kq=V.kq||0,comp=V.cmp||1;
  for(let k=0;k<N;k++){
   while(hi<hits.length&&hits[hi][2]<=k){const h=hits[hi++],acc=h[1]>.95?1:0,glide=V.tie&&V.gate>0;V.tlf=h[0];if(!glide){V.lf=h[0];V.fe=1;V.fa=kat>=1?1:0;V.kf=acc?kda:kd}
    V.acc=acc;if(acc)V.ae=Math.min(1.35,V.ae*.5+1);V.gate=h[3]?h[4]:Math.max(1,Math.round(h[4]*gt));V.tie=h[3];V.sl=glide?1:0}
   if(V.sl)V.lf+=(V.tlf-V.lf)*kg;
   const dt=Math.min(.45,Math.pow(2,V.lf+tu)/SR);let p=V.ph+dt;if(p>=1)p-=1;V.ph=p;
   const q=p+.5-(p>=.5?1:0);let osc=(1-wv)*(2*p-1-blep(p,dt))+wv*.8*((p<.5?1:-1)+blep(p,dt)-blep(q,dt));
   if(drv>.001){/* grind: a second saw a few cents sharp thickens it, and the pair is clipped before the filter, so the filter sweeps
     through the distortion instead of the distortion sitting on top of it */
    const d2=dt*1.004;let p2=V.ph2+d2;if(p2>=1)p2-=1;V.ph2=p2;osc+=drv*.6*(2*p2-1-blep(p2,d2));osc=th(osc*og)*ogn}
   if(V.gate>0){V.gate--;V.amp+=(1-V.amp)*ka}else V.amp*=kr;
   V.fa+=(1-V.fa)*kat;const fx=V.fe*V.fa;
   if(((c++)&7)===0){/* an accent opens the filter only a little further (under an octave, a little more when accents follow each other)
       and adds a touch of Squelch: most of what it does is play louder and close faster, so it punches instead of squeaking */
    const fc=cl(Math.max(clo,cut*mc*Math.pow(2,em*fx*5+acA*V.acc*V.ae*fx*asw*1.8)),25,9000);g=1-Math.exp(-2*Math.PI*fc/SR);
    const rq=Math.min(.94,res+sqz*Math.min(1,.15+.85*fx+.3*asw*acA*V.acc*V.ae));kq=rq*4.1;comp=1+rq*1.3}
   V.fe*=V.kf;V.ae*=kas;
   /* the ladder, driven: every stage saturates, more so with Drive, so the filter itself growls */
   const x=th((osc-kq*y[3])*fg);if(drv>.001){const s0=th(y[0]),s1=th(y[1]),s2=th(y[2]);y[0]+=g*(x-s0);y[1]+=g*(s0-s1);y[2]+=g*(s1-s2);y[3]+=g*(s2-th(y[3]))}
   else{y[0]+=g*(x-y[0]);y[1]+=g*(y[0]-y[1]);y[2]+=g*(y[1]-y[2]);y[3]+=g*(y[2]-y[3])}
   let o=y[3]*comp*V.amp*(.62+.45*acA*V.acc)*1.3/(1+drv*.8);
   if(drv>.001&&!dty){/* and after it, a full-band overdrive with a lopsided clip, its top rolled off, so the body stays and the mids grind */
    const cl_=(th(o*pg+.3)-th3)*.8;V.t1+=(cl_-V.t1)*kt;V.t2+=(V.t1-V.t2)*kt;o=o*(1-.6*drv)+V.t2*drv}
   if(AD)o=AD(o,V.xL);o=eqs(o,V.eL,EQ);
   a[k]+=o;b[k]+=o}
  V.g=g;V.c=c;V.kq=kq;V.cmp=comp}
 /* the Vintage and Modern engines. Origin above is the 303 as it was. These two are a denser, fatter line in the modern
    acid-plugin mold: up to seven unison saws spread across the stereo field, a second oscillator up to two octaves either
    way, a resonator that clips the oscillators before the filter, a driven ladder per side, then a three-band distortion
    (lows held, mids ground hard, highs bitten) with Character from soft to hard, and Drive also squeezing the lot so it
    stays thick. Vintage uses a slimmer pulse, a warmer filter and rolls off more of the top */
 acidK(i,hits,a,b,m,eng){const V=this.av[i],P=k=>this.P(i,k),y=V.y,yR=V.yR,tu=P('tune')/12+(P('fine')+this.bend*200)/1200+this.oupT,mod=eng===2;
  const sq=this.sq,wv=cl(P('character'),0,1),cut=P('cut')*Math.pow(2,sq*this.G('xsq')*2.5),res=P('res')*.68,sqz=cl(P('sqz')+sq*this.G('xsqr')*.6,0,1),em=P('envm')+sq*this.G('xsq')*.4,dec=Math.max(.05,P('sdec'))*(1+sq*.6),acA=P('accent'),mc=Math.pow(2,m*P('mCut')*3);
  const kd=fall(dec),kda=fall(Math.max(.03,P('adec'))*(1+sq*.6)),kg=1-Math.exp(-1/(.05*SR)),ka=1-Math.exp(-1/(.003*SR)),kr=Math.exp(-1/(.01*SR)),kas=Math.exp(-1/(.25*SR));
  /* the extra 303 controls: where the filter can close to, the filter envelope's attack, how long accents take to close and how far
     they sweep, how much of each step the note holds, a tone stage after the filter, and a choice of distortion */
  const clo=P('cutlo'),ea=P('eatk'),kat=ea<.0006?1:1-Math.exp(-1/(ea*SR)),asw=P('asw'),gt=P('gate'),dty=Math.round(P('dtyp')),EQ=eqc(P('bass'),P('treb')),AD=dty?mkDist(dty,P('drive'),P('dchar')):null;
  const U=Math.round(P('uni')),det=P('detune')*(U>1?1:0),spr=U>1?P('spread'):0,st=spr>.01,obl=P('obl'),obr=Math.pow(2,Math.round(P('obt'))/12),pw=mod?.5:.42;
  const ur=[],ul=[],urr=[];for(let u=0;u<U;u++){const o=U>1?u/(U-1)*2-1:0;ur.push(Math.pow(2,o*det/1200));const an=(cl(o*spr,-1,1)+1)*Math.PI/4;ul.push(Math.cos(an));urr.push(Math.sin(an))}
  const un=1.2/Math.sqrt(U),drv=P('drive'),ch=P('dchar'),og=(mod?1.6:1.25)+drv*5,ogn=1/th(og),fg=(mod?1.3:1.1)*(1+drv*1.5),fmax=mod?9000:6000;
  /* three bands, split at 220 Hz and 2.2 kHz: the lows barely driven so the body stays, the mids hardest, the highs between */
  const k1=1-Math.exp(-2*Math.PI*220/SR),k2=1-Math.exp(-2*Math.PI*2200/SR),kt=1-Math.exp(-2*Math.PI*(mod?8500:5000)/SR),gl=1+drv*2,gm=1+drv*drv*(mod?36:20),gh=1+drv*(mod?9:4),
   hk=1+ch*3,nm=1/th(hk),bi=ch*.25,thb=th(bi),mix=Math.min(1,drv*2.5),cA=1-Math.exp(-1/(.004*SR)),cR=1-Math.exp(-1/(.09*SR)),cth=.7,crt=drv*.6,gain=1.6;
  const dist=(x,d)=>{d[0]+=(x-d[0])*k1;d[1]+=(x-d[1])*k2;const lo=d[0],mi=d[1]-d[0],hi_=x-d[1];
   const w=th(lo*gl*1.5)*.9+(th(mi*gm*hk+bi)-thb)*nm*.75+th(hi_*gh*hk)*nm*.35;d[2]+=(w-d[2])*kt;return x*(1-mix)+d[2]*mix};
  let hi=0,g=V.g,c=V.c,kq=V.kq||0,comp=V.cmp||1;const ph=V.uph;
  for(let k=0;k<N;k++){
   while(hi<hits.length&&hits[hi][2]<=k){const h=hits[hi++],acc=h[1]>.95?1:0,glide=V.tie&&V.gate>0;V.tlf=h[0];if(!glide){V.lf=h[0];V.fe=1;V.fa=kat>=1?1:0;V.kf=acc?kda:kd}
    V.acc=acc;if(acc)V.ae=Math.min(1.35,V.ae*.5+1);V.gate=h[3]?h[4]:Math.max(1,Math.round(h[4]*gt));V.tie=h[3];V.sl=glide?1:0}
   if(V.sl)V.lf+=(V.tlf-V.lf)*kg;
   const d0=Math.min(.45,Math.pow(2,V.lf+tu)/SR);let L=0,Rr=0;
   for(let u=0;u<U;u++){const dt=Math.min(.45,d0*ur[u]);let p=ph[u]+dt;if(p>=1)p-=1;ph[u]=p;const q=p-pw+(p<pw?1:0);
    const o=(1-wv)*(2*p-1-blep(p,dt))+wv*.8*((p<pw?1:-1)+blep(p,dt)-blep(q,dt));L+=o*ul[u];Rr+=o*urr[u]}
   L*=un;Rr*=un;if(!st){L=(L+Rr)*.7071;Rr=L}
   if(obl>.001){const dt=Math.min(.45,d0*obr);let p=V.phb+dt;if(p>=1)p-=1;V.phb=p;const o=obl*(2*p-1-blep(p,dt));L+=o;Rr+=o}
   /* the resonator: the oscillators clip before the filter */
   L=th(L*og)*ogn;Rr=st?th(Rr*og)*ogn:L;
   if(V.gate>0){V.gate--;V.amp+=(1-V.amp)*ka}else V.amp*=kr;
   V.fa+=(1-V.fa)*kat;const fx=V.fe*V.fa;
   if(((c++)&7)===0){const fc=cl(Math.max(clo,cut*mc*Math.pow(2,em*fx*5+acA*V.acc*V.ae*fx*asw*1.8)),25,fmax);g=1-Math.exp(-2*Math.PI*fc/SR);
    const rq=Math.min(.94,res+sqz*Math.min(1,.15+.85*fx+.3*asw*acA*V.acc*V.ae));kq=rq*4.1;comp=1+rq*1.3}
   V.fe*=V.kf;V.ae*=kas;
   let x=th((L-kq*y[3])*fg),s0=th(y[0]),s1=th(y[1]),s2=th(y[2]);y[0]+=g*(x-s0);y[1]+=g*(s0-s1);y[2]+=g*(s1-s2);y[3]+=g*(s2-th(y[3]));
   const ag=comp*V.amp*(.62+.45*acA*V.acc)*gain;let oL=y[3]*ag,oR=oL;
   if(st){x=th((Rr-kq*yR[3])*fg);s0=th(yR[0]);s1=th(yR[1]);s2=th(yR[2]);yR[0]+=g*(x-s0);yR[1]+=g*(s0-s1);yR[2]+=g*(s1-s2);yR[3]+=g*(s2-th(yR[3]));oR=yR[3]*ag}
   if(AD){oL=AD(oL,V.xL);oR=st?AD(oR,V.xR):oL}else{oL=dist(oL,V.dL);oR=st?dist(oR,V.dR):oL}
   oL=eqs(oL,V.eL,EQ);oR=st?eqs(oR,V.eR,EQ):oL;
   /* Drive also squeezes: a quick compressor holds the level up as the distortion piles on */
   const e=Math.max(Math.abs(oL),Math.abs(oR));V.env+=(e-V.env)*(e>V.env?cA:cR);const cg=V.env>cth?1/(1+(V.env/cth-1)*crt):1;
   a[k]+=oL*cg;b[k]+=oR*cg}
  V.g=g;V.c=c;V.kq=kq;V.cmp=comp}
 /* ---- chord stab ---- */
 /* a chord stab, as voice i plays it: each hit sets a new chord (h[5]). Sound sweeps four stabs: a detuned saw stack (house and
    rave), a hollow square, a drawbar organ (the M1 house organ) and an orchestra hit, the New Beat favorite: octave-stacked
    brass with a burst of noise and a pitch that falls into the note. Each note has two oscillators a side, Detune apart. The
    chord is struck, never held: it dies away over Decay, and the gate cuts it at the next chord. A 4-pole filter per side snaps
    shut with Env mod, then Drive saturates the lot, so it sits up front with the acid lines */
 stab(i,hits,a,b,m){const V=this.sv[i],P=k=>this.P(i,k),tu=P('tune')/12+(P('fine')+this.bend*200)/1200+this.oupT;
  const wv=cl(P('character'),0,1)*3,w0=Math.max(0,1-wv),w1=Math.max(0,1-Math.abs(wv-1)),w2=Math.max(0,1-Math.abs(wv-2)),w3=Math.max(0,wv-2),dtn=P('detune')/1200,sub=P('sub'),drv=P('drive');
  const sq=this.sq,cut=P('cut')*Math.pow(2,sq*this.G('xsq')*2),res=cl(P('res')+sq*this.G('xsqr')*.35,0,.95),em=P('envm')+sq*this.G('xsq')*.3,dec=Math.max(.04,P('sdec')),acA=P('accent'),mc=Math.pow(2,m*P('mCut')*3);
  const kd=fall(dec),kt_=fall(Math.min(4,dec*6+.8)),kf=fall(Math.max(.1,Math.min(dec,.4)*.6)),kn=fall(.09),kp=fall(.06),ka=1-Math.exp(-1/(.0008*SR)),kr=Math.exp(-1/(.012*SR)),kq=res*3.6,comp=1+res*1.2,yL=V.yL,yR=V.yR,ph=V.ph,dg=1+drv*6,dn=1/th(dg);
  let hi=0,g=V.g,c=V.c;
  for(let k=0;k<N;k++){
   while(hi<hits.length&&hits[hi][2]<=k){const h=hits[hi++],ch=h[5]||[h[0]],n=Math.min(6,ch.length+(sub>.01?1:0));V.n=n;
    for(let j=0;j<n;j++){const j2=j-(sub>.01?1:0);V.lf[j]=j2<0?ch[0]-1:ch[j2];V.gn[j]=j2<0?sub*1.3:1}
    V.acc=h[1]>.95?1:0;V.vel=h[1];V.fe=1;V.ne=1;V.pe=1;V.gate=h[4];V.att=1;V.tl=0}
   if(V.att){V.amp+=(1-V.amp)*ka;V.tl+=(.32-V.tl)*ka;if(V.amp>.98)V.att=0}else{V.amp*=V.gate>0?kd:kr;V.tl*=V.gate>0?kt_:kr}if(V.gate>0)V.gate--;
   if(V.amp+V.tl<1e-6&&!V.att)continue;
   let sL=0,sR=0;const nsc=1/Math.sqrt(V.n||1),pd=-V.pe*w3*.25/12;
   for(let j=0;j<V.n;j++){const f=Math.pow(2,V.lf[j]+tu+pd),gn=V.gn[j]*nsc;
    for(let s_=0;s_<2;s_++)for(let q2=0;q2<2;q2++){const d=(s_?1:-1)*(q2?-.45:1)*dtn,dt=Math.min(.45,f*Math.pow(2,d)/SR),x=j*4+s_*2+q2;let p=ph[x]+dt;if(p>=1)p-=1;ph[x]=p;
     let o=0;if(w0>0||w3>0)o+=(w0+w3*.7)*(2*p-1-blep(p,dt));if(w1>0){const q=p+.5-(p>=.5?1:0);o+=w1*.8*((p<.5?1:-1)+blep(p,dt)-blep(q,dt))}
     if(w2>0&&!q2){const t=2*Math.PI*p;o+=w2*1.6*(.55*Math.sin(t)+.45*Math.sin(2*t)+.35*Math.sin(3*t)+.3*Math.sin(4*t)+.15*Math.sin(8*t))}
     if(w3>0&&!q2){/* the orchestra hit's octave above */let p2=2*p;p2-=Math.floor(p2);o+=w3*.5*(2*p2-1-blep(p2,Math.min(.45,2*dt)))}
     if(s_)sR+=o*gn;else sL+=o*gn}}
   /* the strike: a burst of noise, loud in the orchestra hit, a click in the rest */
   const nz=V.ne*(.12+w3*1.1);if(nz>1e-4){sL+=this.rnd()*nz;sR+=this.rnd()*nz}
   if(((c++)&7)===0){const fc=cl(cut*mc*Math.pow(2,(em*(.6+.4*V.vel)+acA*V.acc*.5)*V.fe*6),25,SR*.33);g=1-Math.exp(-2*Math.PI*fc/SR)}
   V.fe*=kf;V.ne*=kn;V.pe*=kp;const gA=(V.amp+V.tl)*comp*(2.4+1.2*acA*V.acc)*(.6+.4*V.vel);
   let x=th((sL*.8-kq*yL[3]));yL[0]+=g*(x-yL[0]);yL[1]+=g*(yL[0]-yL[1]);yL[2]+=g*(yL[1]-yL[2]);yL[3]+=g*(yL[2]-yL[3]);
   x=th((sR*.8-kq*yR[3]));yR[0]+=g*(x-yR[0]);yR[1]+=g*(yR[0]-yR[1]);yR[2]+=g*(yR[1]-yR[2]);yR[3]+=g*(yR[2]-yR[3]);
   a[k]+=th(yL[3]*gA*dg)*dn*.9;b[k]+=th(yR[3]*gA*dg)*dn*.9}
  V.g=g;V.c=c}
 /* ---- drums ---- */
 /* starts drum kind dk as note o of voice i at velocity v (1 is an accent). Tone makes it brighter, Decay longer,
    Pick is the snare's and clap's snap and the kick's click, Tune moves every pitch in it */
 drum(o,i,dk,v){const P=k=>this.P(i,k),D=dblend(dk,mweights(P('character')));
  const acc=v>.95?P('accent'):0,tu=Math.pow(2,P('tune')/12),br=Math.pow(2,(P('timbre')-.45)*2)*(1+.35*acc),ds=Math.pow(P('sdec')/.6,.8)*(1+.25*acc),pk=P('pick');
  o.on=1;o.age=0;o.vel=v;o.dk=dk;o.wS=o.wT=o.wG=o.wA=o.wB=0;o.se=o.ne=0;o.f=D.f1*tu;
  const pn=cl((Math.random()*2-1)*P('spread'),-1,1),an=(pn+1)*Math.PI/4;o.gl=Math.cos(an)*1.414;o.gr=Math.sin(an)*1.414;
  /* a voice plays one drum at a time, like the machines: the one before dies away quickly. A closed hat chokes every open hat */
  for(const x of this.notes[i])if(x!==o&&x.on&&x.dk)x.dd.cut=1;
  if(dk===4)for(let j=0;j<8;j++)for(const x of this.notes[j])if(x.on&&x.dk===5)x.dd.cut=1;
  const g=Math.pow(v,1.4)*(1+.4*acc),d=o.dd||(o.dd={z:new Float64Array(4)});d.z.fill(0);d.cut=0;d.cg=1;
  d.p1=0;d.p2=0;d.f0=D.f0*tu/SR;d.f1=D.f1*tu/SR;d.pe=1;d.pk=Math.exp(-1/(D.ps*SR));d.ea=D.aa*g;d.ka=fall(D.ta*ds);d.fb=D.fb*tu/SR;d.eb=D.ab*g;d.kb=fall(D.tb*ds);
  d.an=D.an*g*(dk===2||dk===3?.4+1.2*pk:1);d.nf=svf(D.nf*br*Math.sqrt(tu),D.nq);d.nh=D.nh;d.kn=fall(D.tn*ds);d.en=1;d.nb=Math.round(D.nb);d.bs=Math.round(.0095*SR);d.kbu=fall(.012);
  const M_=dk===8?BELL:METAL;d.am=D.am*g;d.mf=svf(D.mf*br,D.mq);d.mh=D.mh;d.km=fall(D.tm*ds);d.em=1;d.md=M_.map(x=>x*D.ms*tu/SR);d.mp=d.md.map(()=>Math.random());
  d.ac=D.ac*g*(dk===1?2*pk:1);d.cf=cl(D.cf*br,0,1);d.ec=1;d.kc=fall(.004);d.cz=0;d.sat=D.sat;d.cr=D.cr;d.hold=0;d.hc=0}
 /* adds drum o to L and R from sample s0 to end; returns its peak */
 renderDrum(o,L,R,s0,end){const d=o.dd,gl=o.gl,gr=o.gr,z=d.z,md=d.md,mp=d.mp,nm=md.length;let peak=0;
  let p1=d.p1,p2=d.p2,pe=d.pe,ea=d.ea,eb=d.eb,en=d.en,em=d.em,ec=d.ec,cz=d.cz,cg=d.cg,hold=d.hold,hc=d.hc;
  const [na1,na2,na3,nk]=d.nf,[ma1,ma2,ma3,mk]=d.mf,f0=d.f0,f1=d.f1,pk=d.pk,ka=d.ka,kb=d.kb,fb=d.fb,kn=d.kn,km=d.km,kc=d.kc,nb=d.nb,bs=d.bs,kbu=d.kbu;
  const an=d.an,am=d.am,ac=d.ac,cf=.1+.9*d.cf,nh=d.nh,mh=d.mh,kx=d.cut?fall(.012):1,sg=1+d.sat*4,sn_=d.sat>.01?1/th(sg):0;
  const cr=d.cr,cq=Math.pow(2,16-11*cr),cs=1+Math.round(cr*cr*10),t0=o.age-s0;
  for(let k=s0;k<end;k++){const a=t0+k;let y=0;
   if(ea>1e-5){const f=f1+(f0-f1)*pe;pe*=pk;p1+=f;if(p1>=1)p1-=1;y+=sn(p1)*ea;ea*=ka}
   if(eb>1e-5){p2+=fb;if(p2>=1)p2-=1;y+=sn(p2)*eb;eb*=kb}
   if(an>0){/* a clap is a few quick bursts of noise, then its tail */
    if(nb&&a<(nb-1)*bs)en=a%bs===0?1:en*kbu;else if(nb&&a===(nb-1)*bs)en=1;else en*=kn;
    if(en>1e-5){const x=Math.random()*2-1,v3=x-z[1],v1=na1*z[0]+na2*v3,v2=z[1]+na2*z[0]+na3*v3;z[0]=2*v1-z[0];z[1]=2*v2-z[1];y+=((1-nh)*nk*v1*2.2+nh*(x-nk*v1-v2))*en*an}}
   if(am>0&&em>1e-5){let s=0;for(let j=0;j<nm;j++){let q=mp[j]+md[j];if(q>=1)q-=1;mp[j]=q;s+=q<.5?1:-1}s/=nm;
    const v3=s-z[3],v1=ma1*z[2]+ma2*v3,v2=z[3]+ma2*z[2]+ma3*v3;z[2]=2*v1-z[2];z[3]=2*v2-z[3];y+=((1-mh)*mk*v1*3.2+mh*(s-mk*v1-v2)*3.2)*em*am;em*=km}
   if(ac>0&&ec>1e-4){cz+=(Math.random()*2-1-cz)*cf;y+=(a<2?.6:0)*ac+cz*ec*ac*.6;ec*=kc}
   if(sn_)y=th(y*sg)*sn_;
   if(cr>.02){if(++hc>=cs){hc=0;hold=Math.round(y*cq)/cq}y=hold}
   y*=cg;cg*=kx;L[k]+=y*gl;R[k]+=y*gr;const q=y<0?-y:y;if(q>peak)peak=q}
  d.p1=p1;d.p2=p2;d.pe=pe;d.ea=ea;d.eb=eb;d.en=en;d.em=em;d.ec=ec;d.cz=cz;d.cg=cg;d.hold=hold;d.hc=hc;
  if(cg<1e-4||(ea<1e-5&&eb<1e-5&&(en<1e-5||!an)&&(em<1e-5||!am)&&(ec<1e-4||!ac)))peak=0;return peak}
 /* adds note o to L and R from sample s0 to s1. A note being stolen (steal) keeps its slot for the new note */
 render(o,L,R,s0,res,s1=N,steal=0){
  const end=s1;if(end<=s0)return;let peak=0;const gl=o.gl,gr=o.gr;
  if(o.dk){peak=this.renderDrum(o,L,R,s0,end);o.age+=end-s0;if(!steal&&o.age>SR*.02&&peak<2e-5)o.on=0;return}
  if(o.wS){let w=o.w,ax=o.ax,ay=o.ay;const B=o.buf,n=o.n,s=o.s,a=o.a,g=o.g,wl=o.wS*gl,wr=o.wS*gr;
   for(let k=s0;k<end;k++){const x0=B[(w-n)&BM],x1=B[(w-n-1)&BM],y=(1-s)*x0+s*x1,z=a*y+ax-a*ay;ax=y;ay=z;const v=z*g;B[w&BM]=v;w++;L[k]+=v*wl;R[k]+=v*wr;const q=v<0?-v:v;if(q>peak)peak=q}
   o.w=w;o.ax=ax;o.ay=ay}
  if(o.wT){const t=o.tm,tn=o.tn,wl=o.wT*gl,wr=o.wT*gr,ckk=o.ckk,ca=o.ca,cf=o.cf;let ck=o.ck,cz=o.cz;
   for(let k=s0;k<end;k++){let v=0;for(let j=0;j<tn*4;j+=4){const y=t[j]*t[j+2]-t[j+1]*t[j+3];t[j+3]=t[j+2];t[j+2]=y;v+=y}
    if(ck>1e-4){cz+=(Math.random()*2-1-cz)*cf;v+=cz*ck*ca;ck*=ckk}L[k]+=v*wl;R[k]+=v*wr;const q=v<0?-v:v;if(q>peak)peak=q}
   o.ck=ck;o.cz=cz}
  if(o.wG){let gp=o.gp,gp2=o.gp2,gm=o.gm,ge=o.ge,gi=o.gi;const gd=o.gd,gd2=o.gd2,gmd=o.gmd,gek=o.gek,gik=o.gik,wl=o.wG*gl,wr=o.wG*gr;
   for(let k=s0;k<end;k++){gm+=gmd;if(gm>=1)gm-=1;gp+=gd;if(gp>=1)gp-=1;gp2+=gd2;if(gp2>=1)gp2-=1;const md=sn(gm)*gi;gi*=gik;
    const v=(sn(gp+md)*.62+sn(gp2+md*.5)*.38)*ge;ge*=gek;L[k]+=v*wl;R[k]+=v*wr;const q=v<0?-v:v;if(q>peak)peak=q}
   o.gp=gp;o.gp2=gp2;o.gm=gm;o.ge=ge;o.gi=gi}
  if(o.wA){let p1=o.p1,p2=o.p2,env=o.env,fe=o.fe,c1=o.c1,c2=o.c2,a1=o.a1,a2=o.a2,a3=o.a3,age=o.age;const d1=o.d1,d2=o.d2,dk=o.adk,fk=o.fk,wa=o.wA*o.vel*.9,kq=2-1.9*res,top=o.top,f=o.f,wl=wa*gl,wr=wa*gr;
   for(let k=s0;k<end;k++){
    if(((age+k-s0)&15)===0){const fc=Math.min(SR*.45,60+f*1.2+top*fe),gg=Math.tan(Math.PI*fc/SR);a1=1/(1+gg*(gg+kq));a2=gg*a1;a3=gg*a2}
    p1+=d1;if(p1>=1)p1-=1;p2+=d2;if(p2>=1)p2-=1;
    const s1_=2*p1-1-blep(p1,d1),s2=2*p2-1-blep(p2,d2),h=p1+.5-(p1>=.5?1:0),sq=(p1<.5?1:-1)+blep(p1,d1)-blep(h,d1),x=.45*s1_+.35*s2+.3*sq;
    const v3=x-c2,v1=a1*c1+a2*v3,v2=c2+a2*c1+a3*v3;c1=2*v1-c1;c2=2*v2-c2;
    env=age+k-s0<64?Math.min(1,env+1/64):env*dk;fe*=fk;const v=v2*env;L[k]+=v*wl;R[k]+=v*wr;const q=(v<0?-v:v)*wa;if(q>peak)peak=q}
   o.p1=p1;o.p2=p2;o.env=env;o.fe=fe;o.c1=c1;o.c2=c2;o.a1=a1;o.a2=a2;o.a3=a3}
  if(o.wB){let w=o.bw,ax=o.bax,ay=o.bay,h=o.bh,cn=o.bc,gs=o.bgs;const B=o.bb,n=o.bn,s=o.bs,a=o.ba,g=o.bg,q=o.bq,ds=o.bds,wl=o.wB*gl,wr=o.wB*gr;
   if(Math.random()<(end-s0)/SR*2.5)o.bgt=Math.random()<.45?.06:1;const gt=o.bgt;
   for(let k=s0;k<end;k++){const x0=B[(w-n)&BM],x1=B[(w-n-1)&BM],y=(1-s)*x0+s*x1,z=a*y+ax-a*ay;ax=y;ay=z;const v=z*g;B[w&BM]=v*(1+(Math.random()-.5)*.6);w++;
    if(++cn>=ds){cn-=ds;h=Math.round(v*q)/q}gs+=(gt-gs)*.003;const u=h*gs;L[k]+=u*wl;R[k]+=u*wr;const qq=v<0?-v:v;if(qq>peak)peak=qq}
   o.bw=w;o.bax=ax;o.bay=ay;o.bh=h;o.bc=cn;o.bgs=gs}
  if(o.se>1e-5){let sp=o.sp,se=o.se;const sd=o.sd,sek=o.sek;for(let k=s0;k<end;k++){sp+=sd;if(sp>=1)sp-=1;const v=sn(sp)*se;se*=sek;L[k]+=v*gl;R[k]+=v*gr;const q=v<0?-v:v;if(q>peak)peak=q}o.sp=sp;o.se=se}
  if(o.ne>1e-5){let ne=o.ne,nz=o.nz;const nek=o.nek;for(let k=s0;k<end;k++){const x=Math.random()*2-1,v=(x-nz)*.5*ne;nz=x;ne*=nek;L[k]+=v*gl;R[k]+=v*gr;const q=v<0?-v:v;if(q>peak)peak=q}o.ne=ne;o.nz=nz}
  o.age+=end-s0;
  /* a note that has died away frees its slot */
  if(!steal&&o.age>SR*.05&&peak<2e-5)o.on=0}
 /* every pattern starts again from its first step on the next beat, or on beat org */
 reset(org){this.org=org!=null?org:Math.ceil(this.beat+.05);for(const v of this.pv){v.n=0;v.nb=this.org;v.q.length=0;v.seed=v.sf=-1}}
 /* the first grid line of voice i at or after beat b, and the step number it falls on */
 snap(i,v,b){const len=this.T(i,'grid')*this.tm;if(len>0){const m=Math.max(0,Math.ceil((b-this.org)/len-1e-6));v.nb=this.org+m*len;v.n=m}else{v.nb=Math.max(b,this.org)}}
 /* the random values the voice's notes come from, as they stand when the pattern starts */
 reseed(u,i,s){for(let p=0;p<MAXS;p++)u[p]=hs(s,i,p,H_INIT)}
 /* ---- harmony: a pack (H) holds a scene's scale and chord progression, worked out by the page.
    For each chord: which notes around each voice are chord tones (cm), how many scale steps its root
    is from the scene's root (mv), and the sympathetic strings' tuning. During a morph there are two packs ---- */
 /* the chord of pack H at beat b, its place in the progression (k) and a count of chords since the pattern started (ci) */
 chordAt(H,b){const bar=Math.floor((b-this.org)/H.meter+1e-6),T=H.at.length,x=((bar%T)+T)%T,k=H.at[x];return{c:H.ch[k],k,ci:Math.floor(bar/T)*H.ch.length+k}}
 /* the pack that sounds now, for things that can't choose note by note: the one being left until halfway through a morph */
 nowH(){return this.mp<.5&&this.Hf?this.Hf:this.H}
 /* the pattern settings of voice i from the scene it is heading to, or during a morph (f) from the one it is leaving */
 pat(i,v,f){const t=f?this.tf:this.tg,o=i*NV,q=k=>t[o+VI[k]],st=cl(Math.round(q('steps')),1,MAXS);let h=Math.min(st,Math.round(q('hits')));
  /* Fill adds hits until, at the top, every step is one */
  const fa=this.pp&PP_FILL?this.G('xfill'):0;if(fa>0)h=Math.round(h+(st-h)*fa);
  /* a Groove other than Euclid replaces Steps and Hits with one of the grooves the page sends (TPL) */
  /* steps written by hand (ed for a drum, ea for an acid line) replace the groove or the generated line, and are not rotated */
  const ac=Math.round(q('kind'))===AK,E=this.edp&&this.edp[i],ea=ac&&E&&E.a?E.a:null,ed=!ac&&E&&E.d?E.d:null;
  const tp=ed||!ac&&Math.round(q('tmpl'))>0&&TPL[Math.round(q('tmpl'))],ts=ea?ea.length:tp?tp.length:st;if(ac)h=ts;
  return{ac,sb:Math.round(q('kind'))===SK,ea,lock:!!ed,len:q('grid')*this.tm,st:ts,h:tp?[...tp].filter(c=>c!=='.').length:h,r:ed||ea?0:Math.round(q('rot'))%ts,s:Math.round(q('seed')),sh:Math.round(q('nshape')),span:q('span'),u:f?v.uf:v.u,fa,tp}}
 /* an acid line's step pos: whether it plays (g), is accented (a), slides into the next (s) and jumps an octave (o).
    All four come from the step's one random value, so Change rewrites a whole step at a time and the line keeps
    its shape between rewrites. Chance is how many steps play, and Fill (fi) plays more of them */
 astep(i,p,pos,fi){const x=Math.floor(p.u[pos]*4294967296)|0,P=k=>this.P(i,k);
  return{g:hs(x,i,1,1)<Math.max(P('chance'),fi),a:hs(x,i,2,2)<P('acch')+this.sq*this.G('xsqa'),s:hs(x,i,3,3)<P('slch'),o:hs(x,i,4,4)<P('octv')?(hs(x,i,5,5)<.5?-1:1):0}}
 /* a fill: near the end of each phrase (Phrase, in bars), a voice with Fills may break into rolls and extra hits, over the last beat,
    or the last two with Fills above half. Whether it fills this time is the seed's choice, more often the higher Fills is */
 fillAt(i,p,B,s){const f=this.P(i,'fills');if(f<.01||p.ac)return 0;const H=this.H,mt=H?H.meter:4,ph=Math.round(this.G('phrase')),bb=(B-this.org)/mt,bar=Math.floor(bb+1e-6);
  if((bar+1)%ph||(bb-bar)*mt<mt-(f>.5?2:1)-1e-6)return 0;return hs(s,i,Math.floor(bar/ph),H_PHR)<f*1.3?.35+.65*f:0}
 /* Arrange: a scene builds up over its first phrases after it starts, the kick from the start, then hats and shakers,
    then the other drums, and the acid lines and stabs last. From 0.7 up, every fourth phrase once it has built is a
    break, with the kick, snares, claps, toms and rims out. Returns whether voice i plays now */
 arrOn(i){const a=this.G('arr');if(a<.05)return 1;const mt=this.H?this.H.meter:4,ph=Math.max(1,Math.round(this.G('phrase')))*mt,p=Math.floor((this.beat-this.org)/ph+1e-6);if(p<0)return 1;
  const E=Math.max(1,Math.round(a*4)),dk=Math.round(this.T(i,'kind')),pr=dk===1?0:dk===4||dk===5||dk===12?1:dk===AK||dk===SK?3:2;
  if(p<Math.round(pr/3*E))return 0;return a>=.7&&p>=E&&(p-E)%4===3&&(dk===1||dk===2||dk===3||dk===6||dk===7)?0:1}
 /* the length of voice i's loop in settings t, for Change to know which step it is rewriting */
 nst(i,t){const o=i*NV,g=Math.round(t[o+VI.tmpl]);return g>0&&TPL[g]?TPL[g].length:cl(Math.round(t[o+VI.steps]),1,MAXS)}
 /* a groove's step pos: 0 rests, else the velocity. X is an accent, x a hit and g a ghost note. Change makes some steps
    swap, a hit dropping out or a rest becoming a ghost note, and goes on rewriting which ones as the loop plays.
    Accents never swap. Fill (fi) turns rests into ghost notes */
 tstep(p,pos,chg,fi){const c=p.tp[(pos+p.r)%p.st];if(c==='X')return 1;const sw=p.u[pos]<chg*.4;
  if(c==='.')return sw||fi?.45:0;return sw?0:c==='x'?.78:.45}
 /* voice i's note for pattern step pos with settings p: the Shape walks through the hits of the loop, each taking
    its next note from the random value stored at its step. Returns a scale step from the voice's note */
 note(i,p,pos,sl,cm){const sh=p.sh,cnt=cl(1+Math.round(p.span*3*sl),1,SW),mid=(cnt-1)>>1,u=p.u,n=p.st,h=p.h,r=p.r;
  let idx=0,c=0,first=true;
  if(sh===3)idx=Math.floor(u[pos]*cnt);
  else if(sh===5){/* chord tones: the notes in range that belong to the chord playing now */
   const l=[];for(let k=0;k<cnt;k++){const d=k-mid;if(!cm||cm[i*SW+SD+cl(d,-SD,SD)])l.push(k)}
   idx=l.length?l[Math.min(l.length-1,Math.floor(u[pos]*l.length))]:Math.floor(u[pos]*cnt)}
  else for(let q=0;q<=pos;q++){if(!euc(q,n,h,r))continue;const x=u[q];
   if(first){first=false;c=0;idx=sh===4?Math.floor(x*cnt):0}
   else if(sh===4){/* wander: mostly single steps, sometimes a skip or a repeat, turning back at the edges */
    let d=x<.36?-1:x<.72?1:x<.81?-2:x<.9?2:0;idx+=d;if(idx<0)idx=-idx;if(idx>cnt-1)idx=2*(cnt-1)-idx;idx=cl(idx,0,cnt-1)}
   else c+=1+(x>.8?1:0)}
  if(sh===0)idx=c%cnt;else if(sh===1)idx=cnt-1-c%cnt;else if(sh===2){const T=2*(cnt-1);idx=T?(c%T<cnt?c%T:T-c%T):0}
  return idx-mid}
 /* the pitch, as log2 of the frequency, of voice i's note at pattern step pos (step number n, on beat B) in pack H */
 pitchOf(i,H,p,pos,n,B){if(!H)return this.lf[i];const{c,ci}=this.chordAt(H,B),cm=c.cm,o=i*SW+SD;let d=this.note(i,p,pos,H.sl,cm);
  /* Transpose: the voice carries its melody along with the chord's root, decided once for each chord */
  if(c.mv&&hs(p.s,i,ci,H_MOVE)<this.G('move'))d+=c.mv;
  /* Chord pull: a note outside the chord may move to the nearest chord tone */
  if(!cm[o+cl(d,-SD,SD)]&&hs(p.s,i,n,H_FAV)<this.G('favor')){const a=hs(p.s,i,n,H_FAV2)<.5?1:-1;
   for(let j=1;j<4;j++){if(cm[o+cl(d+a*j,-SD,SD)]){d+=a*j;break}if(cm[o+cl(d-a*j,-SD,SD)]){d-=a*j;break}}}
  return H.lf[i]+H.st[o+cl(d,-SD,SD)]}
 /* a stab's chord at pattern step pos: its lowest note is the voice's note for the step (so Shape and Range move it
    through inversions), pulled onto the nearest chord tone, and the chord tones above it make up Notes. Open voicing
    drops the second note from the top an octave; Sub adds the lowest note an octave down. Returns pitches as log2 Hz */
 stabChord(i,H,p,pos,n,B){if(!H)return[this.lf[i]];const{c,ci}=this.chordAt(H,B),cm=c.cm,o=i*SW+SD,at=d=>cm[o+cl(d,-SD,SD)];
  let d=this.note(i,p,pos,H.sl,cm);if(c.mv&&hs(p.s,i,ci,H_MOVE)<this.G('move'))d+=c.mv;d=cl(d,-SD,SD);
  if(!at(d))for(let j=1;j<=SD;j++){if(at(d-j)){d-=j;break}if(at(d+j)){d+=j;break}}
  const nn=cl(Math.round(this.P(i,'stn')),1,5),r=[];for(let k=d;k<=SD&&r.length<nn;k++)if(at(k))r.push(H.lf[i]+H.st[o+k]);
  for(let k=d-1;k>=-SD&&r.length<nn;k--)if(at(k))r.unshift(H.lf[i]+H.st[o+k]);
  if(r.length>2&&this.P(i,'voic')>.5){const x=r.splice(r.length-2,1)[0]-1;r.unshift(x)}
  return r}
 /* plays the pattern of voice i up to the end of this block; returns the notes that start in it as [pitch, velocity, sample].
    A voice that is off, or a drone, keeps its pattern in time without playing it.
    During a morph each step comes from the new scene with a chance that grows as the morph goes on, or else from
    the old one: its rhythm, its notes and its scale and chord. So settings that can't glide, like a step count or a
    scale, change over gradually: the old ones thin out as the new ones come in */
 sched(i,play){const v=this.pv[i],b0=this.beat,b1=b0+N/SR*this.bps,mo=!!this.tf,sT=Math.round(this.T(i,'seed'));
  if(sT!==v.seed)this.reseed(v.u,i,v.seed=sT);
  if(mo){const sF=Math.round(this.tf[i*NV+VI.seed]);if(sF!==v.sf)this.reseed(v.uf,i,v.sf=sF)}
  /* the clock jumped, or the pattern has fallen behind: carry on from the grid line after now */
  if(v.nb<b0-2||v.nb>b1+16)this.snap(i,v,b0);
  for(let guard=0;v.nb<b1&&guard<64;guard++){const B=v.nb,n=v.n,f=mo&&hs(0x2545f491,i,n,H_MORPH)>=this.mp,p=this.pat(i,v,f),s=p.s,len=p.len,pos=n%p.st;
   {const fl=this.fillAt(i,p,B,s);if(fl>p.fa)p.fa=fl}
   const dur=len>0?len:.5*this.tm*(.3+1.4*hs(s,i,n,H_FREE)),chg=this.pp&PP_HOLD?0:this.P(i,'change');v.st=p.st;v.h=p.h;v.r=p.r;v.pos=pos;
   /* Change: each time the loop passes a step, it may draw that step a new random value (in both loops during a morph) */
   if(hs(sT,i,n,H_MUT)<chg)v.u[n%this.nst(i,this.tg)]=hs(sT,i,n,H_NEW);
   if(mo&&hs(v.sf,i,n,H_MUT)<chg)v.uf[n%this.nst(i,this.tf)]=hs(v.sf,i,n,H_NEW);
   if(p.ac){/* an acid line: a note on every step that plays, held for half the step, or to the next one when it slides */
    const st_=k=>p.ea?this.estep(p,k):this.astep(i,p,k,0);let mk=0;for(let k=0;k<p.st;k++)if(st_(k).g)mk|=1<<k;v.mk=mk;const a=p.ea?this.estep(p,pos):this.astep(i,p,pos,p.fa);
    if(a.g){const lp=p.ea?this.lf[i]+a.n/12:this.pitchOf(i,f&&this.Hf?this.Hf:this.H,p,pos,n,B)+a.o;let t=B;if(len>0&&Math.round((B-this.org)/len)%2===1)t+=cl(this.P(i,'swing'),0,1)*len*.5;
     v.q.push({b:t,f:lp,v:a.a?1:.7,p:pos,d:dur*(a.s?1.04:.5),sl:a.s?1:0})}
    v.n=n+1;v.nb=len>0?this.org+(Math.floor((B-this.org)/len+1e-6)+1)*len:B+dur;continue}
   if(p.sb){/* a chord stab plays only where the progression changes chord, on the downbeat of that bar, ringing until the next
     change or for its Decay; a scene with one chord gets one stab each time round its progression. The new loop's first chord is accented */
    const H=f&&this.Hf?this.Hf:this.H,mt=H?H.meter:4,bar=Math.floor((B-this.org)/mt+1e-6);v.mk=-1;
    if(Math.abs(B-this.org-bar*mt)<1e-6){const T=H?H.at.length:1,x=((bar%T)+T)%T;
     if(!H||x===0||H.at[x]!==H.at[(x-1+T)%T]){let L=1;while(H&&L<T&&H.at[(x+L)%T]===H.at[x])L++;
      const ch=this.stabChord(i,H,p,pos,n,B);v.q.push({b:B,f:ch[0],v:x===0?1:.8,p:pos,d:L*mt*.98,ch})}}
    v.n=n+1;v.nb=this.org+(bar+1)*mt;continue}
   let tv=-1;if(p.tp){const cg=p.lock?0:chg;tv=this.tstep(p,pos,cg,p.fa>0&&hs(s,i,n,H_FILL)<p.fa);let mk=0;for(let k=0;k<p.st;k++)if(this.tstep(p,k,cg,0))mk|=1<<k;v.mk=mk}else v.mk=-1;
   if((p.tp?tv>0:euc(pos,p.st,p.h,p.r))&&(tv>=1||p.lock||hs(s,i,n,H_CH)<Math.max(this.P(i,'chance'),p.fa))){
    const Hn=f&&this.Hf?this.Hf:this.H,lp=this.pitchOf(i,Hn,p,pos,n,B),ch=p.sb?this.stabChord(i,Hn,p,pos,n,B):null,drift=cl(this.P(i,'tdrift'),0,1),onBeat=Math.abs(B-this.org-Math.round(B-this.org))<1e-6;
    let vel=tv>=1?1:cl((tv>0?tv:pos===0?1:onBeat?.82:.66)+(hs(s,i,n,H_VEL)-.5)*.3*drift,.2,tv>0?.94:1);
    /* Swing pushes every second grid step late; Drift adds a small random delay */
    let t=B;if(len>0&&Math.round((B-this.org)/len)%2===1)t+=cl(this.P(i,'swing'),0,1)*len*.5;
    t+=hs(s,i,n,H_DRIFT)*drift*dur*.3;
    /* Ratchet: the hit becomes a quick burst of two to four */
    const rn=hs(s,i,n,H_RAT)<Math.max(this.P(i,'ratch'),p.fa*this.G('xfrat'))?2+Math.floor(hs(s,i,n,H_RATN)*3):1;
    for(let j=0;j<rn;j++)v.q.push({b:t+j*dur/rn,f:lp,v:vel*Math.pow(.8,j),p:pos,d:dur/rn,ch})}
   v.n=n+1;v.nb=len>0?this.org+(Math.floor((B-this.org)/len+1e-6)+1)*len:B+dur}
  const dk=Math.round(this.T(i,'kind')),out=[];if(v.q.length){const keep=[];for(const e of v.q){if(e.b<b1){if(play){out.push([e.f,e.v,cl(Math.round((e.b-b0)/this.bps*SR),0,N-1),e.sl||0,Math.round((e.d||.25)/this.bps*SR),e.ch]);v.lit=e.p??-1;v.litc++;const L=this.mlog;if(L)L.n.push([i,Math.max(0,e.b-L.b0),dk>0&&dk!==AK&&dk!==SK?GM[dk]:this.midiOf(e.f),e.v,e.d||.25])}}else keep.push(e)}v.q=keep}
  return out.sort((a,b)=>a[2]-b[2])}
 /* the voice's slow modulation, shared by both voice types: moves V.m toward the chosen shape at phase V.lp */
 wave(i,V,rate,bt){const lp=V.lp,h=(1-Math.cos(Math.PI*lp))/2,sh=this.P(i,'shape')*5,a=Math.min(4,sh|0),fr=sh-a;
  if(a>=4){const z=V.lz3,n=4,d=Math.min(.02,rate*bt*1.2/n);for(let q=0;q<n;q++){const dx=10*(z[1]-z[0]),dy=z[0]*(28-z[2])-z[1],dz=z[0]*z[1]-2.667*z[2];z[0]+=dx*d;z[1]+=dy*d;z[2]+=dz*d}V.chao=cl(z[0]/18,-1,1)}
  const W=j=>j===0?Math.sin(2*Math.PI*lp):j===1?1-4*Math.abs(((lp+.25)%1)-.5):j===2?2*lp-1:j===3?V.r0+(V.r1-V.r0)*h:j===4?V.r1:V.chao;
  V.m+=(W(a)*(1-fr)+W(a+1)*fr-V.m)*(1-Math.exp(-bt/.03))}
 /* plays the pluck side of voice i into vL and vR; returns whether anything sounded */
 plucks(i,dr){const ns=this.notes[i],hits=this.sched(i,this.gateOn&&this.on[i]&&!dr&&this.arrOn(i)),bt=N/SR,V=this.pv[i],P=k=>this.P(i,k);
  const rate=P('rate');V.lp+=rate*bt;if(V.lp>=1){V.lp-=Math.floor(V.lp);V.r0=V.r1;V.r1=Math.random()*2-1}this.wave(i,V,rate,bt);
  const depth=P('depth'),m=V.m*depth*(1-cl((rate-15)/15,0,1));
  const a=this.pa,b=this.pb,res=P('res'),acid=Math.round(this.T(i,'kind'))===AK,stab=Math.round(this.T(i,'kind'))===SK;
  if(stab){if(!hits.length&&this.sv[i].amp+this.sv[i].tl<1e-5&&!ns.some(o=>o.on))return 0;a.fill(0);b.fill(0);this.stab(i,hits,a,b,m);for(const o of ns)if(o.on)this.render(o,a,b,0,res)}
  else if(acid){if(!hits.length&&this.av[i].amp<1e-5&&!ns.some(o=>o.on))return 0;a.fill(0);b.fill(0);this.acid(i,hits,a,b,m);for(const o of ns)if(o.on)this.render(o,a,b,0,res)}
  else{if(!hits.length&&!ns.some(o=>o.on))return 0;
  a.fill(0);b.fill(0);let s0=0;
  /* each new note starts on its own sample: everything rings up to it, then it takes a free slot or the oldest */
  for(const [lp,v,at] of hits){for(const o of ns)if(o.on)this.render(o,a,b,s0,res,at,1);s0=at;const o=ns.find(x=>!x.on)||ns.reduce((p,q)=>q.age>p.age?q:p);this.pluck(o,i,lp,v,m)}
  for(const o of ns)if(o.on)this.render(o,a,b,s0,res)}
  /* then the voice as a whole: ring from its neighbor, fold, drive, the body, level and pan. Drive on a drum hits harder and
     keeps more of its level, for industrial kicks and snares */
  const kd_=Math.round(this.T(i,'kind')),nb=P('nb'),Nb=this.out[(i+7)%8],fo=P('fold'),fg=1+fo*6,dm_=kd_>0&&kd_!==AK&&kd_!==SK,dv=kd_===AK||kd_===SK?0:P('drive'),dg=1+dv*dv*(dm_?26:14),dn=1/Math.pow(dg,dm_?.3:.65),out=this.out[i],dc=this.dc[i];
  const ru=kd_===1?P('rumble'):0,RB=this.rum[i];
  const body=P('body'),wet=Math.min(1,body*6),z=this.bz[i];let c1=0,c2=0,c3=0,e1=0,e2=0,e3=0;
  if(wet>.001){const f1=900*Math.pow(120/900,body),f2=f1*2.27,K=.35,g1=Math.tan(Math.PI*f1/SR),g2=Math.tan(Math.PI*f2/SR);c1=1/(1+g1*(g1+K));c2=g1*c1;c3=g1*c2;e1=1/(1+g2*(g2+K));e2=g2*e1;e3=g2*e2}
  const lv=P('level'),g=lv*lv*.55*(1-depth*P('mLevel')*(.5-.5*V.m)),pan=cl(P('pan')+m*P('mPan'),-1,1),an=(pan+1)*Math.PI/4,gl=Math.cos(an)*g*1.41,gr=Math.sin(an)*g*1.41,L=this.vL,R=this.vR;
  for(let k=0;k<N;k++){let l=a[k],r=b[k];
   if(nb>.001){const q=Nb[k]*3.2*nb;l=l*(1-nb)+l*q;r=r*(1-nb)+r*q}
   if(fo>.001){l=l*(1-fo)+Math.sin(l*fg)*.7*fo;r=r*(1-fo)+Math.sin(r*fg)*.7*fo}
   if(dv>.001){l=th(l*dg)*dn;r=th(r*dg)*dn}
   if(ru>.001){/* rumble: the kick through a short, dark reverb, distorted, filtered to the sub, and ducked by the kick itself, so
     it rolls in the gaps between kicks */
    const x=(l+r)*.5,B=RB.b,w=RB.w,M=B.length-1,rd=B[(w-RUM_D)&M];let fbk=RB.lp+=(rd-RB.lp)*.35;
    let u=x+fbk*.72;for(let j=0;j<2;j++){const A=RB.a[j],L_=RUM_A[j],wi=RB.ai[j],o=A[(wi-L_)&2047];const v=u+o*.6;A[wi&2047]=v;u=o-v*.6;RB.ai[j]=wi+1}
    B[w&M]=u;RB.w=w+1;let y=th(u*(3+ru*6));RB.l1+=(y-RB.l1)*RUM_K;RB.l2+=(RB.l1-RB.l2)*RUM_K;
    const e=Math.abs(x);RB.e+=(e-RB.e)*(e>RB.e?.05:.0004);const q=RB.l2*ru*2.2/(1+RB.e*14);l+=q;r+=q}
   if(wet>.001){/* two resonances, from a small box up high to a large hollow body down low */
    for(let ch=0;ch<2;ch++){const x=ch?r:l,q=ch*4;let v3=x-z[q+1],v1=c1*z[q]+c2*v3,v2=z[q+1]+c2*z[q]+c3*v3;z[q]=2*v1-z[q];z[q+1]=2*v2-z[q+1];const b1=v1;
     v3=x-z[q+3];v1=e1*z[q+2]+e2*v3;v2=z[q+3]+e2*z[q+2]+e3*v3;z[q+2]=2*v1-z[q+2];z[q+3]=2*v2-z[q+3];const y=x*(1-.35*wet)+wet*(b1+v1*.7)*.55;if(ch)r=y;else l=y}}
   const yl=l-dc[0]+.995*dc[1];dc[0]=l;dc[1]=yl;const yr=r-dc[2]+.995*dc[3];dc[2]=r;dc[3]=yr;
   out[k]+=th((yl+yr)*.5);L[k]+=yl*gl;R[k]+=yr*gr}
  return 1}
 /* ---- drone voices: LCDrone's voice, holding the voice's note ---- */
 /* with Drones set to follow, a drone whose note isn't in the chord glides to the nearest chord tone, looking down first */
 droneOff(i){const H=this.nowH();if(!H||!H.df)return 0;const cm=this.chordAt(H,this.beat).c.cm,o=i*SW+SD;if(cm[o])return 0;
  for(let j=1;j<4;j++){if(cm[o-j])return H.st[o-j];if(cm[o+j])return H.st[o+j]}return 0}
 drone(i,dr){
  const V=this.dv[i],c=this.c,o=i*NV,P=k=>c[o+VI[k]],n=N,bt=n/SR,T=this.time,s=V.seed;
  const on=this.on[i]&&dr;V.env=on?Math.min(1,V.env+bt/P('atk')):Math.max(0,V.env-bt/P('rel'));
  const rate=P('rate'),aud=cl((rate-15)/15,0,1),depth=P('depth');
  if(aud<=0||(!on&&V.env<=0)){V.lp+=rate*bt;if(V.lp>=1){V.lp-=Math.floor(V.lp);V.r0=V.r1;V.r1=Math.random()*2-1}}
  if(!on&&V.env<=0){V.lf=null;V.gl=V.gr=0;return 0}
  const tl=this.lf[i]+this.droneOff(i);if(V.lf===null)V.lf=tl;
  V.lf+=(tl-V.lf)*(1-Math.exp(-bt*4/this.G('glide')));
  this.wave(i,V,rate,bt);
  const m=V.m*depth*(1-aud),dr_=P('drift')*this.G('gdrift')*16;
  const wob=(r,q)=>(Math.sin(T*r+s+q)+Math.sin(T*r*1.618+s*2.1+q*3))*.5;
  const tim=cl(P('timbre')+m*P('mTimbre')*.5,0,1);
  const f=Math.pow(2,V.lf+this.oup+(P('fine')+this.bend*200+dr_*wob(.23,0)+m*P('mPitch')*100)/1200),base=Math.min(.4,f/SR),det=P('detune');
  const L=this.L,R=this.R,F=this.F;L.fill(0);R.fill(0);
  const fa=P('fm')*.95;if(fa>.001){for(let k=0;k<n;k++){V.fm+=base*2;if(V.fm>=1)V.fm-=1;F[k]=1+fa*sn(V.fm)}}else F.fill(1);
  const nb=P('nb'),nm=P('nbm'),Nb=this.out[(i+7)%8],nf=nb*(1-nm)*2.2,ring=nb*nm,AM=V.am;
  if(nf>.001)for(let k=0;k<n;k++)F[k]+=nf*Nb[k];
  if(aud>0){const pd=aud*depth*P('mPitch')*.9,ad=aud*depth*P('mLevel'),inc=rate/SR,sh=P('shape')*5,a=Math.min(4,sh|0),fr=sh-a;let p=V.lp,r0=V.r0,r1=V.r1;
   const A=(j,p)=>j===0?sn(p):j===1?1-4*Math.abs(((p+.25)%1)-.5):j===2?2*p-1:j===3?r0+(r1-r0)*p:r1;
   for(let k=0;k<n;k++){p+=inc;if(p>=1){p-=1;r0=r1;r1=Math.random()*2-1}const y=A(a,p)*(1-fr)+A(a+1,p)*fr;F[k]+=pd*y;AM[k]=1-ad*(.5-.5*y)}V.lp=p;V.r0=r0;V.r1=r1}
  if(nf>.001||aud>0)for(let k=0;k<n;k++){const y=F[k];F[k]=y<.02?.02:y>2.4?2.4:y}
  const w=[P('pure'),P('warm'),P('lush'),P('dark'),P('sub'),P('noise'),P('broken')],w0=V.w;
  const act=j=>w[j]>.0005||w0[j]>.0005;
  if(act(0)){let tot=0;const am=[];for(let j=0;j<8;j++){const x=Math.pow(j+1,-(2.6-2.1*tim))*(.62+.38*Math.sin(T*(.31+.083*j)+s*(j+1)))*(base*(j+1)<.45?1:0);am.push(x);tot+=x*x}
   const g=.62/Math.sqrt(tot+.15),d=(w[0]-w0[0])/n;
   for(let j=0;j<8;j++){const b=base*(j+1)*Math.pow(2,det*.06*wob(.17,j)/12),pn=(j&1?1:-1)*Math.min(.5,j*.12),al=am[j]*g*(1-pn),ar=am[j]*g*(1+pn);let p=V.pu[j],ww=w0[0];
    for(let k=0;k<n;k++){p+=b*F[k];p-=p|0;const y=sn(p)*ww;L[k]+=y*al;R[k]+=y*ar;ww+=d}V.pu[j]=p}}
  if(act(1)){const d=(w[1]-w0[1])/n,pw=.5+.12*Math.sin(T*.37+s),sq=tim*.85;
   for(let j=0;j<3;j++){const b=base*Math.pow(2,((j-1)*det+dr_*.5*wob(.31,j+5))/1200),al=.3*(1-(j-1)*.35),ar=.3*(1+(j-1)*.35);let p=V.wa[j],ww=w0[1];
    for(let k=0;k<n;k++){const dt=b*F[k];p+=dt;p-=p|0;let q=p+pw;q-=q|0;const y=(saw(p,dt)-sq*saw(q,dt))*ww;L[k]+=y*al;R[k]+=y*ar;ww+=d}V.wa[j]=p}}
  if(act(2)){const d=(w[2]-w0[2])/n,k1=1-Math.exp(-2*Math.PI*Math.min(.3,base*(2+18*tim*tim)));let lz=V.lz,rz=V.rz;const A=this.A,B=this.B;A.fill(0);B.fill(0);
   for(let j=0;j<6;j++){const b=base*(j===5?2:1)*Math.pow(2,(LUSH[j]*(4+det*.9)+5*wob(.43,j)+dr_*.4*wob(.2,j+9))/1200),pn=(j&1?.75:-.75);let p=V.lu[j];const g=j===5?.12:.25,al=g*(1-pn),ar=g*(1+pn);
    for(let k=0;k<n;k++){const dt=b*F[k];p+=dt;p-=p|0;const y=saw(p,dt);A[k]+=y*al;B[k]+=y*ar}V.lu[j]=p}
   let ww=w0[2];for(let k=0;k<n;k++){lz+=(A[k]-lz)*k1;rz+=(B[k]-rz)*k1;L[k]+=lz*1.5*ww;R[k]+=rz*1.5*ww;ww+=d}V.lz=lz;V.rz=rz}
  if(act(3)){const d=(w[3]-w0[3])/n,ix=.05+.55*tim+.12*wob(.19,2),fb=.06+.14*tim,ng=2*Math.sin(Math.PI*Math.min(.2,base*(2.5+wob(.13,4))));let [p,q,r]=V.da,la=V.last,n1=V.n1,n2=V.n2,ww=w0[3];
   for(let k=0;k<n;k++){const b=base*F[k];p+=b;p-=p|0;q+=b*.5;q-=q|0;r+=b*1.4983;r-=r|0;
    const u=Math.random()*2-1;n1+=ng*n2;n2+=ng*(u*.12-n1-.08*n2);
    la=sn(p+ix*sn(q+.35*ix*sn(r))+fb*la);const y=(la*.5+n1*(.25+.3*tim))*ww,z=(la*.5+n2*(.25+.3*tim))*ww;L[k]+=y;R[k]+=z;ww+=d}
   V.da[0]=p;V.da[1]=q;V.da[2]=r;V.last=la;V.n1=n1;V.n2=n2}
  if(act(4)){const d=(w[4]-w0[4])/n;let p=V.sub,ww=w0[4];for(let k=0;k<n;k++){p+=base*.5;p-=p|0;const y=sn(p)*ww*.7;L[k]+=y;R[k]+=y;ww+=d}V.sub=p}
  if(act(5)){const d=(w[5]-w0[5])/n;let ww=w0[5];for(let k=0;k<n;k++){L[k]+=(Math.random()-.5)*ww;R[k]+=(Math.random()-.5)*ww;ww+=d}}
  if(act(6)){const d=(w[6]-w0[6])/n,kx=.12+1.15*tim;if(Math.random()<bt*2.2)V.bm=[1,1,1,.5,1.5,2,.97,1.06][Math.random()*8|0];if(Math.random()<bt*1.6)V.bg=Math.random()<.45?.12:1;
   let {b1,b2,y1,y2,bgs}=V,ww=w0[6];for(let k=0;k<n;k++){const b=Math.min(.45,base*F[k]*V.bm);b1+=b*(1+.6*y2);b1-=b1|0;b2+=b*1.4983*(1+.6*y1);b2-=b2|0;y1=sn(b1+kx*y2);y2=sn(b2+kx*.83*y1);bgs+=(V.bg-bgs)*.01;const g=.5*ww*bgs;L[k]+=y1*g;R[k]+=(.6*y1+.55*y2)*g;ww+=d}
   V.b1=b1;V.b2=b2;V.y1=y1;V.y2=y2;V.bgs=bgs}
  for(let j=0;j<7;j++)w0[j]=w[j];
  const fo=P('fold'),fg=1+fo*6,dg=1+P('drive')*P('drive')*14,dn=1/Math.pow(dg,.65);
  const fc=Math.max(20,Math.min(.42*SR,P('cut')*Math.pow(2,(tim-.5)*3+m*P('mCut')*3))),g=Math.tan(Math.PI*fc/SR),rs=P('res')*cl((.4-fc/SR)/.2,0,1),k1=1.6-1.5*rs,k2=1.6-.6*rs;
  const a1=1/(1+g*(g+k1)),a2=g*a1,a3=g*a2,b1=1/(1+g*(g+k2)),b2=g*b1,b3=g*b2,z=V.f;
  const lev=P('level'),amp=V.env*V.env*lev*lev*.25*(1-depth*(1-aud)*P('mLevel')*(.5-.5*V.m)),pan=cl(P('pan')+m*P('mPan'),-1,1),an=(pan+1)*Math.PI/4;
  const gl=Math.cos(an)*1.414*amp,gr=Math.sin(an)*1.414*amp,dl=(gl-V.gl)/n,ddr=(gr-V.gr)/n,out=this.out[i],ev=V.env;let x0=V.gl,x1=V.gr;
  for(let ch=0;ch<2;ch++){const B=ch?R:L,O=ch?this.vR:this.vL,q=ch*4,dd=ch?ddr:dl;let gg=ch?x1:x0,c1=z[q],c2=z[q+1],c3=z[q+2],c4=z[q+3],dcv=V.dc[ch];
   for(let k=0;k<n;k++){let x=B[k];if(ring>.001)x=x*(1-ring)+x*Nb[k]*3.2*ring;if(fo>.001)x=x*(1-fo)+Math.sin(x*fg)*.7*fo;x=th(x*dg)*dn;
    let v3=x-c2,v1=a1*c1+a2*v3,v2=c2+a2*c1+a3*v3;c1=2*v1-c1;c2=2*v2-c2;x=v2;
    v3=x-c4;v1=b1*c3+b2*v3;v2=c4+b2*c3+b3*v3;c3=2*v1-c3;c4=2*v2-c4;
    dcv+=(v2-dcv)*.0014;v2-=dcv;let y=v2*gg;gg+=dd;if(aud>0)y*=AM[k];if(!ch)out[k]+=th(v2)*ev;O[k]+=y}
   z[q]=c1;z[q+1]=c2;z[q+2]=c3;z[q+3]=c4;V.dc[ch]=dcv}
  V.gl=gl;V.gr=gr;return 1}
 /* one voice: its drone and its plucks (the notes of a voice just switched to Drone ring on), then its sends.
    The voice's output (vs) goes to the dry mix and the space send, partly through the glitch effects by its Glitch send */
 voice(i){const dr=this.T(i,'vtype')>.5,L=this.vL,R=this.vR;L.fill(0);R.fill(0);this.out[i].fill(0);
  const a=this.drone(i,dr),b=this.plucks(i,dr),VL=this.vs[i*2],VR=this.vs[i*2+1];
  if(!a&&!b){if(!this.quiet[i]){VL.fill(0);VR.fill(0);this.quiet[i]=1}this.bus[i]=this.P(i,'gsend');return 0}this.quiet[i]=0;
  const bus=this.P(i,'gsend'),snd=this.P(i,'send'),I=this.I;this.bus[i]=bus;let pk=0;
  /* Drop fades the voice out quickly while it is held, and back in after */
  const d0=this.dg[i],d1=d0+(this.dgT[i]-d0)*(1-Math.exp(-N/SR/.012)),dd=(d1-d0)/N;this.dg[i]=d1;
  for(let ch=0;ch<2;ch++){const Y=ch?R:L,VS=ch?VR:VL,M=ch?this.mR:this.mL,S=ch?this.sR:this.sL,GM=I[ch],GS=I[ch+2];
   for(let k=0;k<N;k++){const y=Y[k]*(d0+dd*k);VS[k]=y;const yb=y*bus,yd=y-yb;M[k]+=yd;S[k]+=yd*snd;GM[k]+=yb;GS[k]+=yb*snd;const q=y<0?-y:y;if(q>pk)pk=q}}
  return pk*2}
 /* ---- pattern pads ---- */
 /* a new set of held pattern pads: Strum and Cascade play as soon as they are pressed */
 pads(m){const was=this.pp;this.pp=m;const on=b=>(m&b)&&!(was&b);
}
 /* a held Strum strums again on the next line of its grid, counted from where the patterns started */
 strumAfter(){const r=this.strumRep();this.strumNext=r>0?this.org+(Math.floor((this.beat-this.org)/r+1e-6)+1)*r:Infinity}
 /* how often a held Strum strums again, in beats; 0 is only once */
 strumRep(){const r=SREP[Math.round(this.GT('xsrep')*4)];return r<0?(this.H?this.H.meter:4):r}
 /* the pluck voices that are on, each with its chord tone nearest its own note, or the nearest at or below it shifted down
    by so many scale steps (down). Returns [voice, pitch] pairs */
 chordTones(down){const H=this.nowH();if(!H)return[];const cm=this.chordAt(H,this.beat).c.cm,o=[];
  for(let i=0;i<8;i++){if(!this.on[i]||this.T(i,'vtype')>.5)continue;const b=i*SW+SD,at=d=>cm[b+cl(d,-SD,SD)];let d=0;
   if(down==null){if(!at(0))for(let j=1;j<=SD;j++){if(at(-j)){d=-j;break}if(at(j)){d=j;break}}}
   else{d=-down;while(d>-SD&&!at(d))d--}
   o.push([i,H.lf[i]+H.st[b+cl(d,-SD,SD)]])}return o}
 /* Strum: every pluck voice plays its nearest chord tone, one after another from the lowest up, the highest down, or turn about */
 strum(){const l=this.chordTones();if(!l.length)return;const way=Math.round(this.GT('xsdir')*2),up=way===0||way===2&&this.sdir>0;if(way===2)this.sdir=-this.sdir;
  l.sort((a,b)=>up?a[1]-b[1]:b[1]-a[1]);const gap=this.G('xstrum')*this.bps,vel=this.G('xpvel');
  l.forEach(([i,f],k)=>this.pv[i].q.push({b:this.beat+k*gap,f,v:vel}))}
 /* Cascade: a run through the voices from the highest to the lowest, each playing a chord tone at or below its note,
    then again an octave lower for each extra octave of range. It can rise instead, or fall and rise */
 cascade(){const H=this.nowH();if(!H)return;const passes=1+Math.round(this.GT('xcrng')*2),way=Math.round(this.GT('xcway')*2),step=CSTEP[Math.round(this.GT('xcasc')*4)],vel=this.G('xpvel');
  let run=[];for(let p=0;p<passes;p++)run=run.concat(this.chordTones(p*H.sl).sort((a,b)=>b[1]-a[1]));if(!run.length)return;
  if(way===1)run.reverse();else if(way===2)run=run.concat(run.slice(0,-1).reverse());
  run.forEach(([i,f],k)=>this.pv[i].q.push({b:this.beat+k*step,f,v:vel*(1-.25*k/run.length)}));this.cascEnd=this.beat+run.length*step}
 /* once a block: the grid stretch, Octave up, which voices Drop and Break keep, and how far Squelch is in */
 padTick(bt){const pp=this.pp;this.tm=(pp&PP_HALF?2:1)*(pp&PP_DOUBLE?.5:1);
  this.oupT=pp&PP_OCT?OUP[Math.round(this.GT('xoup')*3)]:0;this.oup+=(this.oupT-this.oup)*(1-Math.exp(-bt/.04));
  this.dgT.fill(1);if(pp&PP_DROP){const keep=1+Math.round(this.GT('xdrop')*2),l=R_(8).filter(i=>this.on[i]).sort((a,b)=>this.lf[a]-this.lf[b]);l.forEach((v,k)=>{if(k>=keep)this.dgT[v]=0})}
  /* Break: the kick drops out, and with more Break the snares and claps, then every drum but the hats and shakers */
  if(pp&PP_BRK){const b=this.GT('xbrk');for(let i=0;i<8;i++){const dk=Math.round(this.T(i,'kind'));if(dk===1||b>.33&&(dk===2||dk===3)||b>.66&&dk>0&&dk!==AK&&dk!==SK&&dk!==4&&dk!==5&&dk!==12)this.dgT[i]=0}}
  /* Squelch: eases in and out over a quarter second, so it can be ridden like the 303's knobs */
  this.sq+=((pp&PP_SQ?1:0)-this.sq)*(1-Math.exp(-bt/.25))}
 /* ---- glitch: LCDrone's, working on the dry mix, the send and (for separate files) every voice ---- */
 initGlitch(){const n=this.gn=pow2(5*SR);this.gb=[0,1,2,3].map(()=>new Float32Array(n));this.go=[0,1].map(()=>new Float32Array(n));
  this.gw=0;this.gs=0;this.gsi=0;this.gsr=1;this.ev=null;this.gx=0;this.tsp=1;this.lag=0;this.lg=1;this.rec2=0;this.hw=0;this.hl=0;this.hp2=0;this.hold=0;this.fzw=0;this.fzp=0;this.force=0;this.cnt2=0;this.held=new Float64Array(20);this.fdc=new Float64Array(20);this.gr=Array.from({length:6},(_,i)=>({p:0,t:0,len:0,s:1,q:i/6}));this.mst=0;this.act2=0;
  this.wb=[0,1].map(()=>new Float32Array(pow2(.1*SR)));this.ww=0;this.wd=0;this.wl=[0,0,0,0];this.wg=1;this.wgs=1;this.wcr=0;this.wfol=0}
 event(type,pos,len,rnd){const E={type,start:pos-len,len,s:1,t:0};
  if(type===0){E.len=Math.max(40,len/Math.pow(2,Math.floor(Math.random()*(2+3*rnd))));E.start=pos-E.len;if(Math.random()<rnd*.25)E.s=-1}
  if(type===1)E.s=-1;if(type===2)E.s=JUMP[Math.random()*(3+5*rnd)|0];return E}
 glitch(){
  const sr=SR,n=N,bt=n/sr,G=k=>this.c[8*NV+GI[k]],CN=this.stem?20:4,vs=this.vs,vo=this.vo,bs=this.bus,IN=this.IN||(this.IN=new Float64Array(20)),I=this.I,B=this.gb,O=this.go,GN=this.gn,gm=GN-1,spb=sr/this.bps,slice=G('gslice'),rnd=G('rnd'),lo=G('loose'),slen=cl(slice*spb,96,GN*.4)|0;
  const chance=G('gchance'),crush=G('gcrush'),smear=G('gsmear'),tape=G('gtape'),fb=G('gfb'),mix=G('gmix'),hold=this.tg[8*NV+GI.ghold]>.5&&(this.hold||this.gate>.5&&this.gw>cl(4*spb,2000,GN*.7)),m1=this.man&1,m2=this.man&2,fx=this.fx,mode=m1?1:fx&1?2:0,ml=cl(this.mr*spb,96,GN*.4)|0;
  /* slice clock */
  const gp=this.beat/slice;if(lo<.02)this.gs=gp;else{this.gs+=bt*this.bps/slice*this.gsr;let d=gp-this.gs;d-=Math.round(d);this.gs+=d*(1-lo)*(1-lo)*Math.min(1,bt*6)}
  const si=Math.floor(this.gs),edge=si>this.gsi||this.gsi-si>1;if(edge){this.gsi=si;this.gsr=Math.pow(2,(Math.random()*2-1)*lo*1.6)}
  if(hold&&!this.hold){this.hw=this.gw;this.hl=cl(4*spb,2000,GN*.7)|0;this.hp2=0}this.hold=hold;
  const base=()=>(hold?this.hw-this.hl+this.hp2:this.gw-1)-this.lag;
  /* pads that loop the last slice: stutter and reverse */
  if(mode&&(mode!==this.mmode||this.mrc)){const s=mode===1?1:-1;this.ev={type:0,start:base()-ml,len:ml,s,t:0,man:1,g:1}}
  else if(!mode&&this.mmode)this.ev=null;
  else if(!mode&&(edge||this.force)){const w=[G('gstut'),G('grev'),G('gpit'),G('gdrop')],tot=w[0]+w[1]+w[2]+w[3];
   if(tot>.01&&(this.force||Math.random()<chance)){let q=Math.random()*tot,j=0;while(j<3&&(q-=w[j])>0)j++;this.ev=this.event(j,base(),slen,rnd);this.evl=this.force&&!edge?1:0}
   else if(edge){if(this.evl)this.evl=0;else this.ev=null}}
  this.mst=m1;this.mmode=mode;this.force=0;this.mrc=0;
  if(m2&&this.fzw<.001)this.fzp=base();
  const tm=fx&16;if(tm)this.tup=1;const busy=tm||this.tup||this.ev||this.gx>.0005||crush>.001||smear>.001||tape>.004||this.tsp<.998||this.lag>0||hold||fb>.002||m2||this.fzw>.0005;
  this.act2+=((busy?1:0)-this.act2)*(busy?1:1-Math.exp(-bt/.02));
  const M=[this.mL,this.mR,this.sL,this.sR],write=!hold&&!mode;
  if(!busy){for(let k=0;k<n;k++){const w=this.gw&gm;for(let c=0;c<4;c++){const x=I[c][k];B[c][w]=x;M[c][k]+=x}O[0][w]=I[0][k];O[1][w]=I[1][k];for(let c=4;c<CN;c++){const y=vs[c-4][k],z=y*bs[(c-4)>>1];B[c][w]=z;O[c-2][w]=z}this.gw++}
   for(let j=0;j<16;j++)vo[j].set(vs[j]);return}
  const tT=cl(1-tape*1.03,0,1),tsd=1/(G('xtape')*sr),tsu=1/(G('xspin')*sr),rdec=1-G('xdec')*.6,rpit=Math.pow(2,PST(G('xpitch'))/12),bits=Math.pow(2,13*(1-crush)+.8),dsf=1+crush*crush*38,ca=Math.min(1,crush*25),H=this.held,hk=Math.min(1,smear*1.3),x=this.gX||(this.gX=new Float64Array(20)),g=this.gG||(this.gG=new Float64Array(20));
  for(let k=0;k<n;k++){
   const w=this.gw&gm;for(let c=0;c<4;c++)IN[c]=I[c][k];for(let c=4;c<CN;c++)IN[c]=vs[c-4][k]*bs[(c-4)>>1];
   if(write){for(let c=0;c<CN;c++){let f=0;if(fb>.002){f=O[c<4?c&1:c-2][(this.gw-slen)&gm];this.fdc[c]+=(f-this.fdc[c])*.002;f=(f-this.fdc[c])*fb*(c===2||c===3?.5:1)}B[c][w]=fb>.002?th(IN[c]+f):IN[c]}}
   if(tm)this.tsp=Math.max(0,this.tsp-tsd);else if(this.tup){this.tsp=Math.min(tT,this.tsp+tsu);if(this.tsp>=tT-.001)this.tup=0}else this.tsp+=(tT-this.tsp)*(5/sr);
   let hg=1;if(hold){this.hp2+=1;if(this.hp2>=this.hl)this.hp2=0;hg=Math.min(1,this.hp2/160,(this.hl-this.hp2)/160)}
   if(this.tsp<.997)this.lag+=1-this.tsp;else if(this.lag>0)this.rec2=1;
   if(this.lag>GN*.6)this.rec2=1;
   if(this.rec2){this.lg-=.004;if(this.lg<=0){this.lg=0;this.lag=0;this.rec2=0}}else if(this.lg<1)this.lg=Math.min(1,this.lg+.004);
   const pos=(hold?this.hw-this.hl+this.hp2:this.gw)-this.lag,pi=Math.floor(pos),pf=pos-pi,pg=hg*this.lg*Math.min(1,this.tsp*6);
   const E=this.ev;this.gx+=((E?1:0)-this.gx)*.02;
   if(pf>0){for(let c=0;c<CN;c++){const b=B[c];x[c]=(b[pi&gm]+(b[(pi+1)&gm]-b[pi&gm])*pf)*pg}}else for(let c=0;c<CN;c++)x[c]=B[c][pi&gm]*pg;
   if(this.gx>.0005){const E2=E||this.lastE,gx=this.gx;if(E2){this.lastE=E2;
     if(E2.type===3){for(let c=0;c<CN;c++)x[c]*=1-gx}
     else{let a=Math.abs(E2.s),dur=E2.len/a;if(E2.t>=dur){E2.t=0;if(E2.man){E2.g*=rdec;E2.s=cl(Math.abs(E2.s*rpit),.125,4)*Math.sign(E2.s);a=Math.abs(E2.s);dur=E2.len/a}}const q=E2.s>0?E2.start+E2.t*E2.s:E2.start+E2.len-E2.t*a,qi=Math.floor(q),qf=q-qi,wn=Math.min(1,E2.t/36,(dur-E2.t)/36);E2.t++;
      for(let c=0;c<CN;c++){const b=B[c];x[c]=x[c]*(1-gx)+(b[qi&gm]+(b[(qi+1)&gm]-b[qi&gm])*qf)*wn*gx*(E2.g??1)}}}}
   this.fzw+=((m2?1:0)-this.fzw)*.0012;const gw=Math.max(hk,this.fzw);
   if(gw>.0005){g.fill(0);
    for(const r of this.gr){if(r.t>=r.len){const fz=this.fzw>.3,L=(fz?.12+.2*Math.random():.05+.22*Math.random())*sr|0;r.s=Math.random()<rnd*.35?(Math.random()<.5?.5:2):1;r.len=r.len?L:(r.q*.2*sr|0)+200;r.t=0;r.p=(fz?this.fzp-Math.random()*.07*sr:pos-Math.random()*smear*1.7*sr)-L*2}
     const s=ST[(r.t/r.len*.5*TAB)|0],e=s*s*.66,i=(r.p+r.t*r.s)|0;r.t++;for(let c=0;c<CN;c++)g[c]+=B[c][i&gm]*e}
    const cv=Math.sqrt(1-gw),sv=Math.sqrt(gw);for(let c=0;c<CN;c++)x[c]=x[c]*cv+g[c]*sv}
   if(ca>0){this.cnt2+=1;if(this.cnt2>=dsf){this.cnt2-=dsf;for(let c=0;c<CN;c++)H[c]=Math.round(x[c]*bits)/bits}for(let c=0;c<CN;c++)x[c]+=(H[c]-x[c])*ca}
   if(write){O[0][w]=x[0];O[1][w]=x[1];for(let c=4;c<CN;c++)O[c-2][w]=x[c]}
   if(CN>4)for(let c=4;c<CN;c++)vo[c-4][k]=vs[c-4][k]-IN[c]*mix+x[c]*mix;else for(let j=0;j<16;j++)vo[j][k]=vs[j][k];
   for(let c=0;c<4;c++)M[c][k]+=I[c][k]*(1-mix)+x[c]*mix;
   if(write)this.gw++}}
 /* the strings tuned to the scale: their tuning and how long they ring, set once a block */
 strings(amt){const f=this.sym;this.yc=f?Math.min(12,f.length):0;const t60=1.5+6*amt;
  for(let j=0;j<this.yc;j++){const hz=Math.pow(2,f[j]),d=cl(SR/hz,8,this.yn-4),di=Math.ceil(d);this.yd[j]=di;this.yf[j]=di-d;this.yg[j]=Math.pow(10,-3/(t60*hz))}}
 process(_,outs){
  const O=outs[0],n=N,sr=SR,bt=n/sr;if(!this.tg||!O[0])return true;const c=this.c,t=this.tg,a=1-Math.exp(-bt/.045);
  for(let i=0;i<c.length;i++)c[i]+=(t[i]-c[i])*a;
  this.time+=bt;this.bend+=(this.bendT-this.bend)*a;
  const {mL,mR,sL,sR}=this,G=k=>c[8*NV+GI[k]];mL.fill(0);mR.fill(0);sL.fill(0);sR.fill(0);for(const b of this.I)b.fill(0);
  const bpm=this.ext?this.ext.bpm:G('tempo');this.bps=bpm/60;
  this.padTick(bt);
  for(let i=0;i<8;i++){const p=this.voice(i);this.pk[i]=Math.max(p,this.pk[i]*.97)} /* meters fall slowly, so each pluck shows */
  if(this.mlog){const L=this.mlog;if(Math.abs(bpm-L.bpm)>.25){L.bpm=bpm;L.t.push([Math.max(0,this.beat-L.b0),bpm])}
   for(let i=0;i<8;i++)this.droneNote(i,this.gateOn&&this.on[i]&&this.T(i,'vtype')>.5?this.midiOf(this.lf[i]+this.droneOff(i)):-1)}
  this.beat+=bt*this.bps;
  this.glitch();
  /* Start is instant, a groovebox not a drone; stopping still fades out over a few seconds */
  const g0=this.gate;this.gate=this.gateOn?Math.min(1,g0+bt/.01):Math.max(0,g0-bt/6);
  /* the gate feeds the effects too, so fading out leaves the reverb to ring */
  const e0=g0*g0,de=(this.gate*this.gate-e0)/n;
  /* sound pads: one smoothed amount each. 1 dive, 2 echo send, 3 echo tail, 4 wash, 5 crush */
  const fx=this.fx,pe=this.pe,ef=(j,on,up,dn)=>{pe[j]+=((on?1:0)-pe[j])*(1-Math.exp(-bt/(on?up:dn)))};
  pe[1]=on1(pe[1],fx&32,bt/G('xdive'),bt/.25);ef(2,fx&64,.01,.03);ef(3,fx&64,.01,1.5+G('xecho')*5);ef(4,fx&128,.15,.8);ef(5,fx&256,.004,.03);
  const cbits=Math.pow(2,1+G('xbits')*11),crt=1+G('xcrate')*G('xcrate')*60,hv=pe[5],plv=1-hv*(1-G('xlvl')),wsh=pe[4],thS=pe[2],thM=pe[3];
  /* delay: ping-pong, its time a division of the beat. Echo throw can pick its own division */
  const dm=this.dn-1,beats=thM>.01&&G('xetime')>.02?ET[Math.min(7,G('xetime')*8|0)]:this.tg[8*NV+GI.dtime],tgt=Math.min(this.dn-4,beats*60/bpm*sr);if(!this.dd)this.dd=tgt;const dd0=this.dd;this.dd+=(tgt-dd0)*(1-Math.exp(-bt/.25));const dst=(this.dd-dd0)/n;
  const dfb=Math.max(G('dfb'),G('xecho')*thM),dk=1-Math.exp(-2*Math.PI*Math.min(.4,G('dtone')/sr)),dmx=Math.max(G('dmix'),.8*thM);
  /* sympathetic strings */
  {const H=this.nowH();this.sym=H?this.chordAt(H,this.beat).c.sym:null}
  const ya=G('symp'),yOn=this.sym&&(ya>.001||this.yE>1e-6),ym=this.yn-1,yn=this.yn,yb=this.yb,yd=this.yd,yf=this.yf,ygn=this.yg,yz=this.yz,yIn=.006;if(yOn)this.strings(ya);const yc=yOn?this.yc:0,yg=Math.sqrt(ya)*1.2;let yE=0;
  /* reverb */
  const fzT=this.tg[8*NV+GI.freeze]>.5?1:0;this.fr+=(fzT-this.fr)*(1-Math.exp(-bt/.12));const fz=this.fr,size=G('size'),dec=G('decay'),rm=this.rn-1,rb=this.rb,x=this.x;
  const dk2=1-Math.exp(-2*Math.PI*Math.min(.45,G('damp')/sr)),rk=dk2+(1-dk2)*fz,gs=[],d0=[],dsl=[];
  for(let j=0;j<8;j++){const l=LEN[j]*.001*size*sr,q=l+G('rmod')*sr*.0012*(1+Math.sin(this.time*(.31+.11*j)+j*1.7))*(1-fz);if(!this.rd[j])this.rd[j]=q;d0.push(this.rd[j]);this.rd[j]+=(q-this.rd[j])*(1-Math.exp(-bt/.3));dsl.push((this.rd[j]-d0[j])/n);const gd=Math.pow(10,-3*l/(dec*sr));gs.push(gd+(1-gd)*fz)}
  const shm=G('shimmer')*.55*(1-fz),pm=this.pn-1,pT=G('predelay')*sr,p0=this.pd;this.pd+=(pT-p0)*(1-Math.exp(-bt/.3));const ps=(this.pd-p0)/n,rvm=Math.max(G('rmix'),(.5+.5*G('xwash'))*wsh);
  /* master */
  const f0=G('mcut'),dv=pe[1]*pe[1]*(3-2*pe[1]),f=f0>G('xdlow')?f0*Math.pow(G('xdlow')/f0,dv):f0,g=Math.tan(Math.PI*Math.min(.45*sr,f)/sr),kq=1.414-1.3*(G('mres')+(Math.max(G('mres'),G('xdres'))-G('mres'))*dv)*cl((.4-f/sr)/.2,0,1),a1=1/(1+g*(g+kq)),a2=g*a1,a3=g*a2,z=this.ms,hk=1-Math.exp(-2*Math.PI*G('lowcut')/sr),hp=this.hp;
  const sg=1+G('sat')*G('sat')*9,sn2=1/Math.pow(sg,.6),wd=G('width'),vol=G('master')*G('master')*1.5;
  const wr_=G('wear'),wn=this.wb[0].length-1,wT=wr_*sr*(.006+.0028*Math.sin(this.time*4.1)+.0016*Math.sin(this.time*1.3+2)+.00016*Math.sin(this.time*43)),wd0=this.wd;this.wd+=(wT-wd0)*(1-Math.exp(-bt/.02));const wds=(this.wd-wd0)/n,won=wr_>.0015||this.wd>.01,wk=1-Math.exp(-2*Math.PI*Math.min(.45,18000*Math.pow(.09,wr_)/sr)),wm=Math.min(1,wr_*12);
  if(Math.random()<bt*(2+wr_*9))this.wg=1-wr_*.95*Math.pow(Math.random(),3);
  const SRB=this.rec&&this.sr_,su=this.su;
  let {dw,rw,sg:gr,sz,yw}=this;const {dL,dR,pL,pR,rz,sb,dz,dh}=this,oL=O[0],oR=O[1]||O[0],SWN=8192;
  for(let k=0;k<n;k++){
   const e=e0+de*k,dl0=mL[k]*e,dr0=mR[k]*e,il=sL[k]*e+dl0*thS,ir=sR[k]*e+dr0*thS,dl=dl0*(1-wsh),drr=dr0*(1-wsh);
   let rp=dw-(dd0+dst*k);let ri=Math.floor(rp),rf=rp-ri;let yl=dL[ri&dm]+(dL[(ri+1)&dm]-dL[ri&dm])*rf,yr=dR[ri&dm]+(dR[(ri+1)&dm]-dR[ri&dm])*rf;
   dz[0]+=(yl-dz[0])*dk;dz[1]+=(yr-dz[1])*dk;dh[0]+=(dz[0]-dh[0])*.004;dh[1]+=(dz[1]-dh[1])*.004;yl=dz[0]-dh[0];yr=dz[1]-dh[1];
   /* ping-pong: the sound goes in on the left, and each repeat crosses to the other side */
   dL[dw&dm]=th((il+ir)*.5+yr*dfb);dR[dw&dm]=th(yl*dfb);
   let ol=0,or=0;
   if(yc){const xin=(il+ir)*yIn,w0=yw&ym;for(let j=0;j<yc;j++){const o=j*yn,i0=(yw-yd[j])&ym,a=yb[o+i0],y=a+(yb[o+((i0+1)&ym)]-a)*yf[j];const z=yz[j]+(y-yz[j])*.55;yz[j]=z;const v=z*ygn[j];yb[o+w0]=xin+v;if(j&1)or+=v;else ol+=v}
    ol*=yg;or*=yg;yE+=ol*ol+or*or}yw++;
   pL[dw&pm]=il+yl*dmx*.6+dl0*wsh*1.5+ol*.5;pR[dw&pm]=ir+yr*dmx*.6+dr0*wsh*1.5+or*.5;
   {const zz=this.rdc;zz[0]+=(pL[dw&pm]-zz[0])*.0015;zz[1]+=(pR[dw&pm]-zz[1])*.0015;pL[dw&pm]-=zz[0];pR[dw&pm]-=zz[1]}const pr=dw-(p0+ps*k),pi=Math.floor(pr),pf=pr-pi;const vl=pL[pi&pm]*(1-pf)+pL[(pi+1)&pm]*pf,vr=pR[pi&pm]*(1-pf)+pR[(pi+1)&pm]*pf;dw++;
   let sh=0;if(shm>.0005){gr+=1/SWN;if(gr>=1)gr-=1;for(let q=0;q<2;q++){let u=gr+q*.5;if(u>=1)u-=1;const sp=rw-2-(1-u)*SWN,si=Math.floor(sp),s=ST[(u*.5*TAB)|0];sh+=sb[si&16383]*s*s}sz+=(sh-sz)*.35;sh=sz*shm}
   for(let j=0;j<8;j++){const b=rb[j],r=rw-(d0[j]+dsl[j]*k),i=Math.floor(r),q=b[i&rm]+(b[(i+1)&rm]-b[i&rm])*(r-i);rz[j]+=(q-rz[j])*rk;x[j]=rz[j]*gs[j]}
   const wl=(x[0]+x[2]-x[4]+x[6])*.6,wr=(x[1]-x[3]+x[5]+x[7])*.6;
   sb[rw&16383]=th((wl+wr)*.5);
   for(let s=1;s<8;s*=2)for(let j=0;j<8;j++)if(!(j&s)){const p=x[j],q=x[j|s];x[j]=p+q;x[j|s]=p-q}
   const inL=(vl*(1-fz)+sh)*.35+1e-15,inR=(vr*(1-fz)+sh)*.35;
   for(let j=0;j<8;j++){const y=x[j]*.35355339+(j&1?inR:inL)*(j&4?-1:1);rb[j][rw&rm]=y>2||y<-2?2*th(y/2):y}rw++;
   const wL=yl*dmx+wl*rvm+ol,wR=yr*dmx+wr*rvm+or;let l=dl+wL,r=drr+wR;
   if(SRB){const q=(this.rp+k)*2,vo=this.vo;for(let i=0;i<8;i++){const a=vo[i*2][k]*e,b=vo[i*2+1][k]*e;SRB[i][q]=a;SRB[i][q+1]=b;if(a>1e-6||a<-1e-6||b>1e-6||b<-1e-6)su[i]=1}SRB[8][q]=wL;SRB[8][q+1]=wR;if(wL>1e-6||wL<-1e-6||wR>1e-6||wR<-1e-6)su[8]=1}
   const mid=(l+r)*.5,sd=(l-r)*.5*wd;l=mid+sd;r=mid-sd;
   {const W=this.wb,q=this.ww&wn;W[0][q]=l;W[1][q]=r;if(won){const p=this.ww-(wd0+wds*k),i=Math.floor(p),f=p-i,zz=this.wl;this.wgs+=(this.wg-this.wgs)*.0012;this.wfol+=(Math.abs(l)-this.wfol)*.0004;
     if(Math.random()<wr_*wr_*.0006)this.wcr=(Math.random()*2-1)*.5*wr_;this.wcr*=.72;const hs_=wr_*wr_*(.006+.07*this.wfol)*e;
     const a=W[0][i&wn]*(1-f)+W[0][(i+1)&wn]*f,b=W[1][i&wn]*(1-f)+W[1][(i+1)&wn]*f;zz[0]+=(a-zz[0])*wk;zz[1]+=(b-zz[1])*wk;zz[2]+=(zz[0]-zz[2])*wk;zz[3]+=(zz[1]-zz[3])*wk;
     const y0=(zz[2]+(a-zz[2])*(1-wm))*this.wgs,y1=(zz[3]+(b-zz[3])*(1-wm))*this.wgs,cr=this.wcr*e;l=y0+(Math.random()-.5)*hs_*2+cr;r=y1+(Math.random()-.5)*hs_*2+cr*.6}this.ww++}
   if(hv>.0005){if(++this.ccnt>=crt){this.ccnt-=crt;this.csh[0]=Math.round(l*cbits)/cbits;this.csh[1]=Math.round(r*cbits)/cbits}l+=(this.csh[0]-l)*hv;r+=(this.csh[1]-r)*hv;l*=plv;r*=plv}
   l=th(l*sg)*sn2;r=th(r*sg)*sn2;
   for(let ch=0;ch<2;ch++){const q=ch*4;let y=ch?r:l;const v3=y-z[q+1],v1=a1*z[q]+a2*v3,v2=z[q+1]+a2*z[q]+a3*v3;z[q]=2*v1-z[q];z[q+1]=2*v2-z[q+1];y=v2;hp[ch]+=(y-hp[ch])*hk;y-=hp[ch];hp[ch+2]+=(y-hp[ch+2])*hk;y-=hp[ch+2];y=.97*th(y*vol);if(ch)oR[k]=y;else oL[k]=y}
  }
  this.dw=dw;this.rw=rw;this.sg=gr;this.sz=sz;this.yw=yw;this.yE=yc?yE/n:0;
  if(this.rec){for(let k=0;k<n;k++){this.rec[this.rp*2]=oL[k];this.rec[this.rp*2+1]=oR[k];this.rp++}
   if(this.rp*2>=REC){const b=this.rec,s=this.sr_&&this.sr_.map((x,i)=>this.su[i]?x:null);this.newRec();this.port.postMessage({chunk:b,stems:s},[b.buffer,...(s||[]).filter(Boolean).map(x=>x.buffer)])}}
  /* the page's meters, morphs and journey all run on this message */
  if(++this.cnt%12===0)this.port.postMessage({m:Array.from(this.pk),env:this.dv.map(v=>v.env),gate:this.gate,ch:this.H?this.H.slot[this.chordAt(this.H,this.beat).k]:-1,beat:this.beat,org:this.org,bps:this.bps,t:currentTime+N/SR,
   rg:this.pv.flatMap(v=>[v.st,v.h,v.r,v.pos,v.lit,v.litc,v.mk])});
  return true}
}
registerProcessor('lcacid',Acid);
