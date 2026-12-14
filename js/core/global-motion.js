/* JMB HUB ambient motion — no libraries, bounded particle count */
(()=>{'use strict';
 if(window.__jmbMotionStarted)return;window.__jmbMotionStarted=true;
 const reduce=window.matchMedia?.('(prefers-reduced-motion: reduce)').matches;
 const fine=window.matchMedia?.('(hover: hover) and (pointer: fine)').matches;
 const scene=document.createElement('div');scene.className='jmb-motion-squares';scene.setAttribute('aria-hidden','true');
 const count=reduce?0:(innerWidth<700?4:9);
 for(let i=0;i<count;i++){const s=document.createElement('i');s.className='jmb-motion-square';s.style.setProperty('--x',(Math.random()*100)+'%');s.style.setProperty('--s',(12+Math.random()*30)+'px');s.style.setProperty('--d',(22+Math.random()*22)+'s');s.style.setProperty('--delay',(-Math.random()*35)+'s');s.style.setProperty('--drift',(-65+Math.random()*130)+'px');scene.append(s)}
 document.body.append(scene);
 if(reduce||!fine)return;
 const canvas=document.createElement('canvas');canvas.id='jmbPointerParticles';canvas.setAttribute('aria-hidden','true');document.body.append(canvas);
 const ctx=canvas.getContext('2d',{alpha:true});if(!ctx)return;
 let w=0,h=0,dpr=1,raf=0,last=0,px=-1000,py=-1000,particles=[],active=false;
 const resize=()=>{dpr=Math.min(devicePixelRatio||1,1.5);w=innerWidth;h=innerHeight;canvas.width=Math.round(w*dpr);canvas.height=Math.round(h*dpr);ctx.setTransform(dpr,0,0,dpr,0,0)};
 const add=(x,y,n=2,power=1)=>{for(let i=0;i<n&&particles.length<72;i++){const a=Math.random()*Math.PI*2,v=(.35+Math.random()*1.8)*power;particles.push({x,y,vx:Math.cos(a)*v,vy:Math.sin(a)*v-0.35,life:28+Math.random()*24,max:52,size:1+Math.random()*2.2})}};
 const pointer=e=>{const x=e.clientX,y=e.clientY;if(px>-500){const dx=x-px,dy=y-py;if(dx*dx+dy*dy>100)add(x,y,Math.min(3,Math.ceil(Math.hypot(dx,dy)/20)),.7)}px=x;py=y;active=true};
 const click=e=>add(e.clientX,e.clientY,18,2.4);
 const draw=t=>{raf=0;if(t-last<32){raf=requestAnimationFrame(draw);return}last=t;ctx.clearRect(0,0,w,h);for(let i=particles.length-1;i>=0;i--){const p=particles[i];p.x+=p.vx;p.y+=p.vy;p.vx*=.985;p.vy=p.vy*.985+.012;p.life--;const a=Math.max(0,p.life/p.max);ctx.beginPath();ctx.fillStyle='rgba(91,218,255,'+(a*.78)+')';ctx.shadowBlur=9;ctx.shadowColor='rgba(42,171,255,.7)';ctx.arc(p.x,p.y,p.size*a,0,Math.PI*2);ctx.fill();if(p.life<=0)particles.splice(i,1)}ctx.shadowBlur=0;if(particles.length)raf=requestAnimationFrame(draw);else active=false};
 const wake=()=>{if(!raf&&particles.length)raf=requestAnimationFrame(draw)};
 addEventListener('resize',resize,{passive:true});addEventListener('pointermove',pointer,{passive:true});addEventListener('pointerdown',click,{passive:true});resize();
 addEventListener('pointermove',()=>{if(active)wake()},{passive:true});
 const tick=()=>{if(particles.length)wake();setTimeout(tick,180)};tick();
})();
