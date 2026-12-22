/** Đỉnh của tấm nền toàn màn. */
export const VERT = "varying vec2 vUv; void main(){ vUv = uv; gl_Position = vec4(position.xy, 0., 1.); }";

/** Hàm nhiễu dùng chung cho shader. */
const NOISE = `
  float h21(vec2 p){ p = fract(p*vec2(123.34,456.21)); p += dot(p,p+45.32); return fract(p.x*p.y); }
  float vn(vec2 p){ vec2 i=floor(p), f=fract(p); f=f*f*(3.-2.*f);
    return mix(mix(h21(i),h21(i+vec2(1,0)),f.x), mix(h21(i+vec2(0,1)),h21(i+vec2(1,1)),f.x), f.y); }
  float fbm(vec2 p){ float a=.5, s=0.; for(int i=0;i<4;i++){ s+=a*vn(p); p=p*2.03+vec2(7.1,3.7); a*=.5; } return s; }`;

/** Mảnh nền: chùm sáng, quầng, hạt phim, nhấp nháy rất nhẹ. */
export const FRAG = `
  varying vec2 vUv; uniform float uT, uAsp, uGrain; ${NOISE}
  void main(){
    vec2 o = vec2(1.08*uAsp, 1.12);
    vec2 p = vec2(vUv.x*uAsp, vUv.y);
    vec2 d = p-o; float L = length(d);
    vec2 dir = normalize(vec2(-.82,-.58));
    float cosA = dot(d/L, dir);
    float cone = smoothstep(.935,.995,cosA);
    float fall = exp(-L*.55);
    float shaft = fbm(vec2(atan(d.y,d.x)*9., L*.6 - uT*.03));
    float beam = cone*fall*(.55+.9*shaft);
    vec3 base = vec3(.039,.027,.035);
    vec3 warm = vec3(1.,.82,.52);
    vec3 c = base + warm*beam*.115;
    c += warm*exp(-length(p-o)*1.6)*.08;
    float v = smoothstep(1.3,.3,length((vUv-.5)*vec2(1.15,1.)));
    c *= .5+.5*v;
    c *= 1. + .012*sin(uT*47.)*step(.5,fract(uT*.7));
    c += (h21(gl_FragCoord.xy+uGrain)-.5)*.03;
    gl_FragColor = vec4(c,1.);
  }`;

/** Đỉnh của hạt bụi sáng trong chùm. */
export const DUST_VERT = `
  attribute vec4 aSeed; uniform float uT, uAsp; varying float vA;
  void main(){
    float sp = .014 + aSeed.z*.012;
    vec2 pos = vec2(aSeed.x, fract(aSeed.y - uT*sp));
    pos.x += sin(uT*.18 + aSeed.w*6.28)*.015;
    float tw = .5+.5*sin(uT*.6+aSeed.w*40.);
    vec2 d = vec2(pos.x*uAsp,pos.y) - vec2(1.08*uAsp,1.12); vec2 dir = normalize(vec2(-.82,-.58));
    float c = dot(normalize(d),dir);
    vA = smoothstep(.93,.99,c)*exp(-length(d)*.5)*(.35+.5*tw)*(.5+aSeed.z);
    gl_Position = vec4(pos*2.-1.,0.,1.); gl_PointSize = 2.0 + aSeed.z*2.0;
  }`;

/** Mảnh của hạt bụi sáng. */
export const DUST_FRAG = "varying float vA; void main(){ vec2 c=gl_PointCoord-.5; float a=smoothstep(.5,.1,length(c)); gl_FragColor=vec4(1.,.9,.7,a*vA); }";
