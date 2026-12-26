// Engine WebGL: satu fragment shader, non-destructive.
const VS = `attribute vec2 p;varying vec2 v;void main(){v=vec2(p.x*.5+.5,.5-p.y*.5);gl_Position=vec4(p,0,1);}`;
const FLOATS = 'halhue halsat exposure contrast highlights shadows whites blacks temp tint vibrance saturation texture clarity dehaze vignette grain gsize grough gcolor gunif sharp srad sdetail smask nrl nrc distortion vertical horizontal rotate aspect scale offx offy defringe cst rh rs gh gs bh bs bw pon phue psat plum prange vmid vround vfeather bloom halation ca dist2 dfill fisheye vhi vx vy vmode gthresh gspread lutamt lsize gblend gbal skL skSh skMid skHi skC skH skA skShow'.split(' ');
const FS = `precision highp float;varying vec2 v;uniform sampler2D img,lut;uniform vec2 res;uniform float px;
uniform float ${FLOATS};uniform float gseed,clipw,u_stabScale,u_readoutRatio;uniform vec4 u_stabCur,u_stabPrev,u_stabNext;uniform vec2 u_readoutDir;uniform mat3 wbm,mwb[4];uniform sampler2D msk;uniform float u_aspect,u_upShow;uniform vec4 crop,ma[4],mb[4],mr[4];uniform vec3 mc[4];uniform int u_upCount;uniform vec2 u_upPos[8],u_upSigma[8];uniform float u_upRadius[8];uniform vec3 u_upColor[8],u_upAdj[8];uniform float angle,turn,ov,A,oa,mirror,kal;uniform vec2 flip;uniform mat3 hom;uniform sampler2D cube;uniform vec2 lgrid;uniform vec3 dmin,dmax;uniform vec3 hsl[8],grade[4],pc;uniform float bwm[8];
const vec3 W=vec3(.2126,.7152,.0722);
float L(vec3 c){return dot(c,W);}
vec3 hue(float h){return clamp(abs(fract(h+vec3(0,2./3.,1./3.))*6.-3.)-1.,0.,1.);}
vec3 toHsv(vec3 c){float M=max(c.r,max(c.g,c.b)),d=M-min(c.r,min(c.g,c.b)),h=0.;
 if(d>1e-5)h=M==c.r?(c.g-c.b)/d:M==c.g?2.+(c.b-c.r)/d:4.+(c.r-c.g)/d;return vec3(fract(h/6.),d/(M+1e-5),M);}
vec3 rgb(vec3 h){return h.z*mix(vec3(1),hue(h.x),h.y);}
vec3 toLin(vec3 c){c=max(c,0.);return mix(c/12.92,pow((c+.055)/1.055,vec3(2.4)),step(.04045,c));}
vec3 toSrgb(vec3 c){c=max(c,0.);return mix(c*12.92,1.055*pow(c,vec3(1./2.4))-.055,step(.0031308,c));}
vec3 balance(vec3 c,mat3 m){return toSrgb(m*toLin(c));}
vec3 S(vec2 u){return texture2D(img,u).rgb;}
vec3 blur(vec2 u,float r){vec2 d=r*px/res;vec3 s=S(u)*4.;
 for(int i=0;i<8;i++){float a=float(i)*.7854;s+=S(u+vec2(cos(a),sin(a))*d*(mod(float(i),2.)<.5?1.:.6));}return s/12.;}
// ambil highlight dulu, baru diburamkan (spiral)
vec3 glow(vec2 u){vec2 d=(4.+gspread*60.)*px/res;float e=pow(2.,exposure/2.2);vec3 s=vec3(0);
 for(int i=0;i<32;i++){float a=float(i)*2.39996,r=sqrt((float(i)+.5)/32.);s+=max(S(u+vec2(cos(a),sin(a))*d*r)*e-gthresh,0.);}return s/32.;}
vec3 slice(vec3 c,float b){float y=floor((b+.5)/lgrid.x);return texture2D(cube,(vec2(b-y*lgrid.x,y)*lsize+c.rg*(lsize-1.)+.5)/(lgrid*lsize)).rgb;}
vec3 film(vec3 c){vec3 q=clamp((c-dmin)/(dmax-dmin),0.,1.);float b=q.b*(lsize-1.),f=floor(b);
 return mix(slice(q,f),slice(q,min(f+1.,lsize-1.)),b-f);}
float hw(float h,float c){float d=abs(h-c);return max(0.,1.-min(d,360.-d)/45.);}
float hash12(vec2 p){vec3 p3=fract(vec3(p.xyx)*.1031);p3+=dot(p3,p3.yzx+33.33);return fract((p3.x+p3.y)*p3.z);}
// nilai terpusat di 0: uniform, atau Gaussian (Box-Muller) dengan simpangan setara
float cell(vec2 p){float a=hash12(p);if(gunif>0.)return(a-.5)*2.;
 return sqrt(-2.*log(max(a,1e-4)))*cos(6.2831853*hash12(p+vec2(37.2,11.7)))*.577;}
float valueNoise(vec2 p){vec2 i=floor(p),f=fract(p),u=f*f*(3.-2.*f);
 return mix(mix(cell(i),cell(i+vec2(1,0)),u.x),mix(cell(i+vec2(0,1)),cell(i+vec2(1,1)),u.x),u.y);}
vec3 applyFilmGrain(vec3 color,vec2 uv,vec2 rs,float amount,float size,float roughness){
 if(amount<=0.)return color;
 vec2 coord=uv*rs*mix(1.,.25,size)+vec2(gseed,gseed*1.7);
 vec3 grain=vec3(mix(valueNoise(coord),cell(coord),roughness));
 if(gcolor>0.){vec2 g=coord+vec2(19.1,73.4),b=coord+vec2(53.7,5.3);
  grain.g=mix(valueNoise(g),cell(g),roughness);grain.b=mix(valueNoise(b),cell(b),roughness);}
 float mid=1.-pow(abs(dot(color,W)-.5)*2.,2.);
 return clamp(color+grain*amount*.18*mix(.35,1.,clamp(mid,0.,1.)),0.,1.);
}
// Konversi Hue (0..1) & Saturation (0..1) dari posisi titik di Color Wheel menjadi vektor warna RGB
vec3 wheelToRGB(float hue, float sat) {
    vec3 k = vec3(1.0, 2.0 / 3.0, 1.0 / 3.0);
    vec3 p = abs(fract(vec3(hue) + k) * 6.0 - 3.0);
    vec3 rgb = clamp(p - 1.0, 0.0, 1.0);
    // Kembalikan offset relatif terhadap abu-abu netral (mean 0)
    float mean = (rgb.r + rgb.g + rgb.b) / 3.0;
    return (rgb - mean) * sat;
}
// 3-way wheels + global + blending + balance
// vec4(hue 0..1, sat 0..1, lum -1..1, unused); blending 0..1; balance -1..1
vec3 applyExpertColorGrading(
    vec3 color,
    vec4 shadows, vec4 midtones, vec4 highlights, vec4 globalCol,
    float blending, float balance
) {
    float lum = dot(color, vec3(0.2126, 0.7152, 0.0722));
    // geser titik tengah pembagian berdasarkan Balance
    float balShift = -balance * 0.25;
    float sEdge = clamp(0.33 + balShift, 0.05, 0.85);
    float hEdge = clamp(0.67 + balShift, 0.15, 0.95);
    // lebar transisi berdasarkan Blending
    float feather = mix(0.08, 0.45, blending);
    float wShadows    = 1.0 - smoothstep(sEdge - feather, sEdge + feather, lum);
    float wHighlights = smoothstep(hEdge - feather, hEdge + feather, lum);
    float wMidtones   = clamp(1.0 - wShadows - wHighlights, 0.0, 1.0);
    vec3 sTint = wheelToRGB(shadows.x, shadows.y) * 0.35;
    vec3 mTint = wheelToRGB(midtones.x, midtones.y) * 0.35;
    vec3 hTint = wheelToRGB(highlights.x, highlights.y) * 0.35;
    vec3 gTint = wheelToRGB(globalCol.x, globalCol.y) * 0.30;
    // Lift (shadows)
    color = color + sTint * wShadows;
    // Gamma (midtones)
    vec3 gammaExp = exp2(-mTint * 1.6 * wMidtones);
    color = pow(max(color, vec3(0.0)), gammaExp);
    // Gain (highlights)
    color = color * (1.0 + hTint * 1.5 * wHighlights);
    // Offset (global)
    color = color + gTint;
    // Luminance tiap roda
    float lumShift = (shadows.z * wShadows + midtones.z * wMidtones + highlights.z * wHighlights) * 0.25
                     + globalCol.z * 0.2;
    color = clamp(color + lumShift, 0.0, 1.0);
    return color;
}
// OKLab (Ottosson) dari / ke RGB linear
float cbrt1(float x){return sign(x)*pow(abs(x),1./3.);}
vec3 linearToOklab(vec3 c){
 float l=cbrt1(dot(c,vec3(.4122214708,.5363325363,.0514459929))),m=cbrt1(dot(c,vec3(.2119034982,.6806995451,.1073969566))),s=cbrt1(dot(c,vec3(.0883024619,.2817188376,.6299787005)));
 return vec3(.2104542553*l+.7936177850*m-.0040720468*s,1.9779984951*l-2.4285922050*m+.4505937099*s,.0259040371*l+.7827717662*m-.8086757660*s);}
vec3 oklabToLinear(vec3 c){
 float l=c.x+.3963377774*c.y+.2158037573*c.z,m=c.x-.1055613458*c.y-.0638541728*c.z,s=c.x-.0894841775*c.y-1.2914855480*c.z;
 l*=l*l;m*=m*m;s*=s*s;
 return vec3(4.0767416621*l-3.3077115913*m+.2309699292*s,-1.2684380046*l+2.6097574011*m-.3413193965*s,-.0041960863*l-.7034186147*m+1.7076147010*s);}
// U Point: bobot = jarak ruang (Gaussian) × kemiripan warna (L dan chroma terpisah)
float computeUPointMask(vec2 uv,vec3 oklab,vec2 p0,float radius,vec3 c0,float aspect,float sigmaL,float sigmaC){
 vec2 dp=(uv-p0)*vec2(aspect,1.);float distSq=dot(dp,dp),r=max(radius,.001);
 float wSpatial=exp(-distSq/(2.*(r*.5)*(r*.5)));
 float dL=oklab.x-c0.x;vec2 dAB=oklab.yz-c0.yz;
 float sl=max(sigmaL,.001),sc=max(sigmaC,.001);
 float wColor=exp(-(dL*dL)/(2.*sl*sl)-dot(dAB,dAB)/(2.*sc*sc));
 return clamp(wSpatial*wColor,0.,1.);
}
// Skin tone di OKLCH: mask = hue x chroma x terang, garis kulit 0.95 rad
vec3 skinTone(vec3 c){
 vec3 lab=linearToOklab(toLin(c));float Lk=lab.x,C=length(lab.yz),h=C>1e-4?atan(lab.z,lab.y):0.;
 const float h0=.95;float to=atan(sin(h0-h),cos(h0-h));
 float m=(1.-smoothstep(.25,.55,abs(to)))*smoothstep(.015,.04,C)*(1.-smoothstep(.18,.28,C))*smoothstep(.12,.22,Lk)*(1.-smoothstep(.94,1.,Lk));
 float sh=1.-smoothstep(.2,.5,Lk),hi=smoothstep(.55,.85,Lk),mid=clamp(1.-sh-hi,0.,1.);
 float nL=clamp(Lk+.25*(skL+skSh*sh+skMid*mid+skHi*hi),0.,1.),nC=max(0.,C*(1.+.5*skC)),nh=h+to*skA+.25*skH;
 vec3 o=mix(lab,vec3(nL,nC*cos(nh),nC*sin(nh)),m);
 if(skShow>.5)o=mix(lab,vec3(.58,.2,.1),m*.55);
 return toSrgb(clamp(oklabToLinear(o),0.,1.));}
void main(){
 vec2 w=v;
 if(mirror>3.5)w.y=w.y<.5?1.-w.y:w.y;else if(mirror>2.5)w.y=w.y>.5?1.-w.y:w.y;else if(mirror>1.5)w.x=w.x<.5?1.-w.x:w.x;else if(mirror>.5)w.x=w.x>.5?1.-w.x:w.x;
 if(kal>1.5){vec2 d=(w-.5)*vec2(oa,1);float s=6.2831853/kal,t=abs(mod(atan(d.y,d.x),s)-s*.5);
  w=vec2(cos(t),sin(t))*length(d)/vec2(oa,1)+.5;w=1.-abs(1.-mod(w,2.));}
 vec2 t0=turn<.5?w:turn<1.5?vec2(w.y,1.-w.x):turn<2.5?1.-w:vec2(1.-w.y,w.x);
 vec2 q=crop.xy+t0*crop.zw;q=mix(q,1.-q,flip);
 vec2 p=(q-.5)*vec2(A,1)-vec2(offx,-offy)*.5;
 float a=-(rotate*.7854+angle),c0=cos(a),s0=sin(a);p=mat2(c0,s0,-s0,c0)*p;
 p/=cos(angle)+max(A,1./A)*abs(sin(angle));p/=1.+scale*.5;p.x/=1.+aspect*.5;float k1=distortion*.3,k2=dist2*.3,rc=(A*A+1.)*.25;
 float fr=length(p);if(fisheye>0.&&fr>0.){float R=sqrt(rc),th=fisheye*1.35;p*=R*tan(th*min(fr/R,1.1))/tan(th)/fr;}
 p*=max(1.+k1*dot(p,p)+k2*dot(p,p)*dot(p,p),.2);if(dfill>0.)p/=max(1.+k1*rc+k2*rc*rc,1.);
 p/=max(1.+vertical*.5*p.y+horizontal*.5*p.x/A,.15);
 vec3 hq=hom*vec3(p/vec2(A,1)+.5,1.);vec2 u=hq.xy/max(hq.z,.0001);
 if(u.x<0.||u.y<0.||u.x>1.||u.y>1.){gl_FragColor=vec4(0,0,0,1);return;}
 // stabilisasi: koordinat sumber digeser setelah crop/warp dipetakan (= diterapkan ke frame asli)
 if(u_stabScale>0.){
  // rolling shutter: waktu baris relatif terhadap baris tengah (= waktu frame yang terukur)
  float al=u_readoutRatio*dot(u-.5,u_readoutDir);
  vec4 st=mix(u_stabCur,al<0.?u_stabPrev:u_stabNext,abs(al));
  vec2 sp=(u-.5)*vec2(A,1)/(u_stabScale*exp(st.w));float sc=cos(st.z),ss=sin(st.z);
  u=mat2(sc,-ss,ss,sc)*sp/vec2(A,1)+.5-st.xy;
  // auto-zoom dimatikan: bagian di luar frame asli tampil hitam, bukan piksel tepi yang melar
  if(u.x<0.||u.y<0.||u.x>1.||u.y>1.){gl_FragColor=vec4(0,0,0,1);return;}}
 vec3 o=S(u),c=o;
 // noise reduction
 if(nrl>0.){vec3 s=vec3(0);float t=0.;for(int x=-2;x<=2;x++)for(int y=-2;y<=2;y++){vec3 n=S(u+vec2(x,y)*px/res);float w=exp(-abs(L(n)-L(o))/(.02+nrl*.1));s+=n*w;t+=w;}c=mix(c,s/t,nrl);}
 if(nrc>0.){vec3 b=blur(u,6.);c=mix(c,L(c)+b-L(b),nrc);}
 if(ca!=0.){vec2 d=(u-.5)*ca*.01;c.r+=S(u+d).r-o.r;c.b+=S(u-d).b-o.b;}
 // detail
 if(sharp>0.){vec3 b=blur(u,.5+srad*2.5);float d=L(o)-L(b);d=clamp(d,-.08-sdetail*.3,.08+sdetail*.3);c+=d*sharp*2.*mix(1.,smoothstep(0.,.12,abs(d)),smask);}
 if(texture!=0.)c+=(o-blur(u,1.5))*texture*1.5;
 if(clarity!=0.)c+=(o-blur(u,12.))*clarity*(1.-abs(L(o)-.5)*2.);
 if(defringe>0.){vec3 h=toHsv(c);float e=abs(L(o)-L(blur(u,3.)));if(h.x>.7&&h.x<.92)c=mix(c,vec3(L(c)),defringe*smoothstep(.01,.08,e));}
 // calibration (netral tetap netral)
 mat3 M=mat3(mix(vec3(.333),hue(rh*.08),1.+rs*.3),mix(vec3(.333),hue(.3333+gh*.08),1.+gs*.3),mix(vec3(.333),hue(.6667+bh*.08),1.+bs*.3));
 c=(M*c)/(M*vec3(1));
 c.g-=cst*.08*(1.-smoothstep(0.,.5,L(c)));
 // white balance, tone
 if(temp!=0.||tint!=0.)c=balance(c,wbm);
 c*=pow(2.,exposure/2.2);
 if(dehaze>0.){float k=dehaze*.45;c=(c-k*.35)/max(1.-k*.35,.2);c=mix(vec3(L(c)),c,1.+dehaze*.25);}
 else if(dehaze<0.)c=mix(c,vec3(.86,.89,.92),-dehaze*.65);
 c=(c-.5)*(1.+contrast*.6)+.5;
 vec4 mm=texture2D(msk,u);
 for(int i=0;i<4;i++){float w=i==0?mm.r:i==1?mm.g:i==2?mm.b:mm.a,Y=L(o);
  if(mr[i].x>1.5)w*=1.-smoothstep(mr[i].w,mr[i].w+.15,distance(o,mc[i]));
  else if(mr[i].x>.5)w*=smoothstep(mr[i].y-.1,mr[i].y,Y)*(1.-smoothstep(mr[i].z,mr[i].z+.1,Y));
  if(w<=0.)continue;
  vec3 d=c*pow(2.,ma[i].x*w*2./2.2);d=(d-.5)*(1.+ma[i].y*w*.6)+.5;d=mix(vec3(L(d)),d,1.+ma[i].z*w);
  if(ma[i].w!=0.||mb[i].z!=0.)d=mix(d,balance(d,mwb[i]),w);
  float q=clamp(L(d),0.,1.);d+=(mb[i].x*.3*smoothstep(.35,.9,q)+mb[i].y*.3*(1.-smoothstep(.1,.65,q))+(Y-L(blur(u,24.)))*mb[i].w)*w;
  c=d;if(abs(ov-float(i))<.5)c=mix(c,vec3(1,.1,.1),w*.45);}
 // Selective control points: kemiripan warna dihitung dari piksel sumber (o), sebelum tone curve & LUT
 if(u_upCount>0){
  vec3 src=linearToOklab(toLin(o)),lab=vec3(0);float shown_=0.;bool touched=false;
  for(int i=0;i<8;i++){
   if(i>=u_upCount)break;
   float m=computeUPointMask(u,src,u_upPos[i],u_upRadius[i],u_upColor[i],u_aspect,u_upSigma[i].x,u_upSigma[i].y);
   if(abs(u_upShow-float(i))<.5)shown_=m;
   vec3 adj=u_upAdj[i];
   if(m<.002||adj==vec3(0))continue;
   if(!touched){lab=linearToOklab(toLin(c));touched=true;}
   vec3 d=lab;d.x+=adj.x*.25;d.x=(d.x-.5)*(1.+adj.y*.6)+.5;d.yz*=1.+adj.z;
   lab=mix(lab,d,m);
  }
  if(touched){lab.x=clamp(lab.x,0.,1.);lab.yz=clamp(lab.yz,-.5,.5);c=toSrgb(clamp(oklabToLinear(lab),0.,1.));}
  c=mix(c,vec3(1,.1,.1),shown_*.6);
 }
 float l=clamp(L(c),0.,1.);
 c+=highlights*.25*smoothstep(.35,.9,l)+shadows*.25*(1.-smoothstep(.1,.65,l));
 c*=1.+whites*.2;c+=blacks*.15*pow(1.-l,3.);
 c=clamp(c,0.,1.);
 c=vec3(texture2D(lut,vec2(c.r*.996+.002,.5)).r,texture2D(lut,vec2(c.g*.996+.002,.5)).g,texture2D(lut,vec2(c.b*.996+.002,.5)).b);
 // vibrance, saturation, HSL
 vec3 h=toHsv(c);
 // vibrance: warna yang masih pudar dinaikkan lebih banyak; hue kulit (15-45 derajat) diredam
 float hd=h.x*360.,skin=smoothstep(0.,15.,hd)*(1.-smoothstep(45.,65.,hd));
 c=mix(vec3(L(c)),c,max(0.,1.+saturation+vibrance*(1.-h.y)*(1.-.7*skin)));
 h=toHsv(clamp(c,0.,1.));float H=h.x*360.;
 float k[8];k[0]=hw(H,0.);k[1]=hw(H,30.);k[2]=hw(H,60.);k[3]=hw(H,120.);k[4]=hw(H,180.);k[5]=hw(H,240.);k[6]=hw(H,270.);k[7]=hw(H,300.);
 vec3 m=vec3(0);float g=0.,t=0.;for(int i=0;i<8;i++){m+=hsl[i]*k[i];g+=bwm[i]*k[i];t+=k[i];}
 m/=max(t,1.);g/=max(t,1.);
 h.x=fract(h.x+m.x*.083);h.z*=1.+m.z*.4*h.y;h.y=clamp(h.y*(1.+m.y),0.,1.);
 // point color
 if(pon>.5){float dh=abs(h.x-pc.x);dh=min(dh,1.-dh);float r=.05+prange*.3,d=length(vec3(dh*2.,(h.y-pc.y)*.5,(h.z-pc.z)*.5)),w=1.-smoothstep(r,r*1.8,d);
  h.x=fract(h.x+phue*.15*w);h.y=clamp(h.y*(1.+psat*w),0.,1.);h.z*=1.+plum*.5*w;}
 c=rgb(h);
 if(bw>.5)c=vec3(L(c)*(1.+g*h.y));
 if(bw<.5&&(skShow>.5||abs(skL)+abs(skSh)+abs(skMid)+abs(skHi)+abs(skC)+abs(skH)+skA>0.))c=skinTone(clamp(c,0.,1.));
 // color grading
 c=applyExpertColorGrading(c,vec4(grade[0],0),vec4(grade[1],0),vec4(grade[2],0),vec4(grade[3],0),gblend,gbal);
 if(lutamt>0.)c=mix(c,film(clamp(c+(hash12(gl_FragCoord.xy)-.5)/255.,0.,1.)),lutamt);
 if(bloom>0.||halation>0.){vec3 g=glow(u);
  c=1.-(1.-clamp(c,0.,1.))*(1.-clamp(g*bloom*3.,0.,1.));c+=L(g)*mix(vec3(1.),hue(halhue/3.6),halsat)*halation*5.;}
 if(vignette!=0.){
  vec2 q=(v-.5-vec2(vx,vy)*.5)*2.;q.x*=mix(1.,oa,clamp(vround,0.,1.));
  float n=mix(4.,2.,clamp((vround+1.)*.5,0.,1.)),d=pow(pow(abs(q.x),n)+pow(abs(q.y),n),1./n),e0=vmid*.85;
  c=clamp(c,0.,1.);float k=smoothstep(e0,e0+max(vfeather*1.15,.02),d)*vignette*(1.-smoothstep(.55,1.,L(c))*vhi);
  if(vmode>1.5)c=mix(c,vec3(step(0.,vignette)),abs(k)*.85);
  else if(vmode>.5)c*=max(1.+k*(vignette<0.?1.:.8),0.);
  else c*=pow(2.,k*1.8);}
 c=applyFilmGrain(clamp(c,0.,1.),v,res/px,grain,gsize,grough);
 if(bw>.5)c=vec3(L(c));
 if(clipw>.5){float hi=max(c.r,max(c.g,c.b));if(hi>=.996)c=vec3(1,.1,.1);else if(hi<=.008)c=vec3(.1,.45,1);}
 if(lutamt>0.&&clipw<.5)c+=(hash12(gl_FragCoord.xy+17.3)+hash12(gl_FragCoord.xy+71.9)-1.)/255.;
 gl_FragColor=vec4(clamp(c,0.,1.),1);
}`;

/* ---------- White balance: adaptasi kromatik Bradford (LMS) di RGB linear ---------- */
const mul3 = (a, b) => [0,1,2].flatMap(r => [0,1,2].map(c => a[r*3]*b[c] + a[r*3+1]*b[3+c] + a[r*3+2]*b[6+c]));
const app3 = (m, v) => [0,1,2].map(r => m[r*3]*v[0] + m[r*3+1]*v[1] + m[r*3+2]*v[2]);
const RGB_XYZ = [.4124564,.3575761,.1804375, .2126729,.7151522,.0721750, .0193339,.1191920,.9503041];
const XYZ_RGB = [3.2404542,-1.5371385,-.4985314, -.9692660,1.8760108,.0415560, .0556434,-.2040259,1.0572252];
const BFD = [.8951,.2664,-.1614, -.7502,1.7135,.0367, .0389,-.0685,1.0296];
const BFD_INV = [.9869929,-.1470543,.1599627, .4323053,.5183603,.0492912, -.0085287,.0400428,.9684867];
const planck = T => [ // lokus benda hitam di CIE 1960 uv (Krystek)
  (.860117757 + 1.54118254e-4*T + 1.28641212e-7*T*T) / (1 + 8.42420235e-4*T + 7.08145163e-7*T*T),
  (.317398726 + 4.22806245e-5*T + 4.20481691e-8*T*T) / (1 - 2.89741816e-5*T + 1.61456053e-7*T*T)];
const D65 = [.19783, .31222], D65_MIRED = 1e6/6504;
// temp, tint: -1..1. Positif = lebih hangat / lebih magenta. Luminance putih tetap (row-major).
function wbMatrix(temp = 0, tint = 0) {
  if (!temp && !tint) return [1,0,0, 0,1,0, 0,0,1];
  const T = 1e6/(D65_MIRED + temp*88), p = planck(T), base = planck(6504), a = planck(T*.99), b = planck(T*1.01);
  let nx = -(b[1]-a[1]), ny = b[0]-a[0]; const len = Math.hypot(nx, ny) * (ny < 0 ? -1 : 1); nx /= len; ny /= len; // normal ke arah hijau
  const u = D65[0] + p[0] - base[0] - nx*tint*.02, v = D65[1] + p[1] - base[1] - ny*tint*.02;
  const k = 2*u - 8*v + 4, x = 3*u/k, y = 2*v/k;
  const src = app3(BFD, app3(RGB_XYZ, [1,1,1])), dst = app3(BFD, [x/y, 1, (1-x-y)/y]);
  const gain = [dst[0]/src[0],0,0, 0,dst[1]/src[1],0, 0,0,dst[2]/src[2]];
  return mul3(XYZ_RGB, mul3(BFD_INV, mul3(gain, mul3(BFD, RGB_XYZ))));
}
const columns = m => [0,3,6,1,4,7,2,5,8].map(i => m[i]);
// kebalikannya untuk eyedropper: cari temp & tint yang membuat sampel jadi netral
function wbNeutral(rgb) {
  const lin = rgb.map(c => c <= .04045 ? c/12.92 : ((c + .055)/1.055)**2.4);
  const err = (t, n) => { const [r, g, b] = app3(wbMatrix(t, n), lin).map(v => Math.max(v, 1e-5)); return [Math.log(r/g), Math.log(b/g)]; };
  const clamp = v => Math.max(-1, Math.min(1, v));
  let t = 0, n = 0;
  for (let i = 0; i < 12; i++) {
    const e = err(t, n), h = 1e-3, a = err(t+h, n), b = err(t, n+h);
    const p = (a[0]-e[0])/h, q = (b[0]-e[0])/h, r = (a[1]-e[1])/h, s = (b[1]-e[1])/h, D = p*s - q*r || 1;
    t = clamp(t - (e[0]*s - q*e[1])/D); n = clamp(n - (p*e[1] - e[0]*r)/D);
  }
  return [t, n];
}

class Engine {
  constructor(canvas) {
    const g = this.gl = canvas.getContext('webgl', { preserveDrawingBuffer: true, antialias: false });
    if (!g) throw new Error('WebGL tidak tersedia');
    this.cv = canvas;
    const pr = g.createProgram();
    for (const [type, src] of [[g.VERTEX_SHADER, VS], [g.FRAGMENT_SHADER, FS]]) {
      const s = g.createShader(type); g.shaderSource(s, src); g.compileShader(s);
      if (!g.getShaderParameter(s, g.COMPILE_STATUS)) throw new Error(g.getShaderInfoLog(s));
      g.attachShader(pr, s);
    }
    g.linkProgram(pr);
    if (!g.getProgramParameter(pr, g.LINK_STATUS)) throw new Error(g.getProgramInfoLog(pr));
    g.useProgram(pr);
    g.bindBuffer(g.ARRAY_BUFFER, g.createBuffer());
    g.bufferData(g.ARRAY_BUFFER, new Float32Array([-1,-1,1,-1,-1,1,1,1]), g.STATIC_DRAW);
    g.enableVertexAttribArray(0); g.vertexAttribPointer(0, 2, g.FLOAT, false, 0, 0);
    this.u = n => g.getUniformLocation(pr, n);
    this.tex = [0, 1, 2, 3].map(i => {
      g.activeTexture(g.TEXTURE0 + i); const t = g.createTexture(); g.bindTexture(g.TEXTURE_2D, t);
      for (const k of [g.TEXTURE_WRAP_S, g.TEXTURE_WRAP_T]) g.texParameteri(g.TEXTURE_2D, k, g.CLAMP_TO_EDGE);
      g.texParameteri(g.TEXTURE_2D, g.TEXTURE_MIN_FILTER, g.LINEAR);
      return t;
    });
    g.uniform1i(this.u('img'), 0); g.uniform1i(this.u('lut'), 1); g.uniform1i(this.u('msk'), 2); g.uniform1i(this.u('cube'), 3);
  }
  get max() { return this.gl.getParameter(this.gl.MAX_TEXTURE_SIZE); }
  setImage(src, w, h) {
    const g = this.gl, s = Math.min(1, this.max / Math.max(w, h));
    const c = document.createElement('canvas'); c.width = Math.round(w * s); c.height = Math.round(h * s);
    c.getContext('2d').drawImage(src, 0, 0, c.width, c.height);
    if (this.base) this.base.width = 0; // lepas memori foto sebelumnya
    this.base = c; this.live = null; this.hk = this.mk = null; this.cache = []; this.raster = null;
  }
  setVideo(video, w, h) { // frame diambil langsung dari <video> setiap render
    const base = { width: w, height: h, getContext: () => { // salinan frame hanya saat eyedropper butuh
      const c = document.createElement('canvas'); c.width = base.width; c.height = base.height;
      const g = c.getContext('2d'); g.drawImage(video, 0, 0, c.width, c.height); return g;
    } };
    if (this.base) this.base.width = 0;
    this.base = base; this.live = video; this.hk = this.mk = null; this.cache = []; this.raster = null;
  }
  upload(unit, ...args) { const g = this.gl; g.activeTexture(g.TEXTURE0 + unit); g.texImage2D(g.TEXTURE_2D, 0, g.RGBA, ...args); }
  prepare(edit) { // heal & mask hanya dihitung ulang bila berubah
    const g = this.gl, live = this.live, heals = live ? [] : edit.heals || [], B = this.base;
    // video: heal, kuas, dan wand tidak dijalankan per frame
    const masks = live ? (edit.masks || []).map(m => ({ ...m, comps: m.comps.filter(c => !STATIC.includes(c.type)) })) : edit.masks || [];
    const hk = JSON.stringify(heals);
    if (live) this.upload(0, g.RGBA, g.UNSIGNED_BYTE, live);
    else if (hk !== this.hk) {
      const c = this.work ||= el('canvas'); c.width = B.width; c.height = B.height; c.getContext('2d').drawImage(B, 0, 0); // set width = kosongkan
      applyHeals(c, heals); this.upload(0, g.RGBA, g.UNSIGNED_BYTE, c); this.hk = hk;
    }
    // seleksi dari warna piksel butuh peta mask yang lebih halus
    const smart = masks.some(m => m.comps.some(c => c.type === 'smart' || c.type === 'wand'));
    if (smart) this.raster ||= new PickRaster(B);
    const keys = masks.map(m => JSON.stringify([m.comps, m.inv, smart])), mk = keys.join('|');
    if (mk !== this.mk) {
      const s = Math.min(1, (smart ? PICK_MAX : 768) / Math.max(B.width, B.height)), W = masks.length ? Math.round(B.width*s) : 1, H = masks.length ? Math.round(B.height*s) : 1;
      const data = new Uint8Array(W*H*4);
      masks.forEach((m, i) => {
        if (this.cache[i]?.key !== keys[i]) this.cache[i] = { key: keys[i], d: maskAlpha(m, W, H, this.raster) };
        for (let p = 0; p < W*H; p++) data[p*4+i] = this.cache[i].d[p*4+3];
      });
      this.upload(2, W, H, 0, g.RGBA, g.UNSIGNED_BYTE, data); this.mk = mk;
    }
    const c = edit.crop || { x: 0, y: 0, w: 1, h: 1, angle: 0, turn: 0 };
    let w = Math.max(1, Math.round(B.width*c.w)), h = Math.max(1, Math.round(B.height*c.h));
    if (c.turn & 1) [w, h] = [h, w];
    if (live) { w = Math.max(2, w - w % 2); h = Math.max(2, h - h % 2); } // encoder butuh ukuran genap
    if (this.cv.width !== w || this.cv.height !== h) { this.cv.width = w; this.cv.height = h; }
    g.viewport(0, 0, w, h); g.uniform1f(this.u('oa'), w/h);
    const m = homography(edit.quad); g.uniformMatrix3fv(this.u('hom'), false, [0,3,6,1,4,7,2,5,8].map(i => m[i]));
    g.uniform4f(this.u('crop'), c.x, c.y, c.w, c.h); g.uniform1f(this.u('angle'), c.angle*Math.PI/180); g.uniform1f(this.u('turn'), c.turn);
    g.uniform2f(this.u('flip'), c.fh ? 1 : 0, c.fv ? 1 : 0);
    g.uniform1f(this.u('A'), B.width/B.height); g.uniform1f(this.u('ov'), this.ov ?? -1);
    // ov >= 10 = overlay titik kontrol ke-(ov-10)
    g.uniform1f(this.u('u_upShow'), (this.ov ?? -1) >= 10 ? this.ov - 10 : -1);
    const ups = (edit.upoints || []).slice(0, 8), pad = f => [...Array(8)].flatMap((_, i) => f(ups[i] || { x: 0, y: 0, r: 0, col: [0,0,0], sl: 1, sc: 1 }));
    g.uniform1i(this.u('u_upCount'), ups.length); g.uniform1f(this.u('u_aspect'), B.width/B.height);
    g.uniform2fv(this.u('u_upPos[0]'), pad(p => [p.x, p.y]));
    g.uniform1fv(this.u('u_upRadius[0]'), pad(p => [p.r]));
    g.uniform3fv(this.u('u_upColor[0]'), pad(p => p.col));
    g.uniform2fv(this.u('u_upSigma[0]'), pad(p => [p.sl, p.sc]));
    g.uniform3fv(this.u('u_upAdj[0]'), pad(p => [p.b || 0, p.c || 0, p.s || 0]));
    const each = f => [0,1,2,3].flatMap(i => f(masks[i] || { adj: {}, range: { type: 0, col: [0,0,0] } }));
    const n = (m, ...k) => k.map(x => (m.adj[x] || 0)/100);
    g.uniform4fv(this.u('ma'), each(m => n(m, 'exposure','contrast','saturation','temp')));
    g.uniform4fv(this.u('mb'), each(m => n(m, 'highlights','shadows','tint','clarity')));
    g.uniformMatrix3fv(this.u('mwb[0]'), false, each(m => columns(wbMatrix(...n(m, 'temp', 'tint')))));
    g.uniform4fv(this.u('mr'), each(m => [m.range.type, (m.range.lo || 0)/100, (m.range.hi ?? 100)/100, (m.range.tol || 0)/100]));
    g.uniform3fv(this.u('mc'), each(m => m.range.col));
  }
  render(edit, lut) {
    const g = this.gl, a = edit.adj, v = k => (a[k] ?? DEF[k] ?? 0) / 100;
    this.prepare(edit); g.activeTexture(g.TEXTURE1);
    g.texImage2D(g.TEXTURE_2D, 0, g.RGBA, 256, 1, 0, g.RGBA, g.UNSIGNED_BYTE, lut);
    FLOATS.forEach(k => g.uniform1f(this.u(k), v(k)));
    // mask merah hanya pratinjau: tidak pernah ikut saat ekspor video
    g.uniform1f(this.u('skShow'), this.skinShow && !(typeof vexp !== 'undefined' && vexp) ? 1 : 0);
    g.uniformMatrix3fv(this.u('wbm'), false, columns(wbMatrix(v('temp'), v('tint'))));
    g.uniform1f(this.u('gseed'), this.seed || 0); g.uniform1f(this.u('clipw'), this.clip ? 1 : 0);
    g.uniform1f(this.u('mirror'), a.mirror || 0); g.uniform1f(this.u('kal'), a.kal || 0);
    const P = edit.point;
    g.uniform1f(this.u('pon'), P ? 1 : 0); g.uniform3fv(this.u('pc'), P || [0, 0, 0]);
    g.uniform3fv(this.u('hsl'), [...Array(8)].flatMap((_, i) => [v('h'+i), v('s'+i), v('l'+i)]));
    g.uniform1fv(this.u('bwm'), [...Array(8)].map((_, i) => v('bw'+i)));
    g.uniform3fv(this.u('grade'), [0,1,2,3].flatMap(i => [(a[`g${i}h`] || 0) / 360, v(`g${i}s`), v(`g${i}l`)]).map(x => a.bw ? 0 : x));
    const T3 = LUTS.get(edit.lutId); // lutamt dimatikan bila LUT tidak ada
    if (T3) {
      if (this.lk !== T3.id) { this.upload(3, T3.cols*T3.n, T3.rows*T3.n, 0, g.RGBA, g.UNSIGNED_BYTE, T3.data); this.lk = T3.id; }
      g.uniform1f(this.u('lsize'), T3.n); g.uniform2f(this.u('lgrid'), T3.cols, T3.rows); g.uniform3fv(this.u('dmin'), T3.min); g.uniform3fv(this.u('dmax'), T3.max);
    } else g.uniform1f(this.u('lutamt'), 0);
    if (a.bw) g.uniform1f(this.u('lutamt'), 0);
    const st = this.live && this.stab?.(); // koreksi frame yang tampil + tetangganya
    for (const k of ['Cur', 'Prev', 'Next']) g.uniform4fv(this.u('u_stab' + k), st ? st[k] : [0, 0, 0, 0]);
    g.uniform1f(this.u('u_stabScale'), st ? st.zoom : 0); g.uniform1f(this.u('u_readoutRatio'), st ? st.ratio : 0);
    g.uniform2fv(this.u('u_readoutDir'), st ? st.dir : [0, 1]);
    const B = this.base; g.uniform2f(this.u('res'), B.width, B.height); g.uniform1f(this.u('px'), Math.max(B.width, B.height) / 2048);
    g.drawArrays(g.TRIANGLE_STRIP, 0, 4);
  }
  pixel(x, y, n = 1) { // x,y 0..1 dari kiri atas; rata-rata n×n piksel
    const g = this.gl, W = this.cv.width, H = this.cv.height, o = new Uint8Array(n*n*4), at = (v, max) => Math.min(Math.max(0, max - n), Math.max(0, Math.floor(v*(max - 1)) - (n >> 1)));
    g.readPixels(at(x, W), at(1 - y, H), n, n, g.RGBA, g.UNSIGNED_BYTE, o);
    return [0, 1, 2].map(k => o.reduce((s, v, i) => i % 4 === k ? s + v : s, 0) / (n*n*255));
  }
  destroy() { this.gl.getExtension('WEBGL_lose_context')?.loseContext(); }
}
