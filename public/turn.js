// The same shader draws the opening images, fallback frames and live figure.
const vertex = `#version 300 es
layout(location=0) in vec3 coords;
layout(location=1) in vec3 normal;
layout(location=2) in float material;
layout(location=3) in vec4 paint;
layout(location=4) in vec2 detail;
uniform mat3 camera;
uniform bool glasses;
uniform vec4 crop;
centroid out vec3 tangent;
centroid out vec3 pos, nrm, base;
centroid out float occlusion;
flat out int id;
void main(){
  pos = coords / vec3(100000.,50000.,100000.) + vec3(0.,.56,0.);
  vec3 p = camera * pos;
  gl_Position = vec4((p.xy-crop.xy)*crop.zw, -p.z, 1.);
  nrm = camera * normal;
  id = int(material);
  base = (id==12 || id==5 || id==4 || id==60 || id==63) ? paint.rgb : paint.rgb * paint.rgb;
  occlusion = paint.a;
  tangent = vec3(0.);
  if(id==5 || id==4){
    vec2 theta = (detail-.5)*vec2(6.283185,3.141593);
    tangent = camera * vec3(cos(theta.x)*cos(theta.y), sin(theta.y), sin(theta.x)*cos(theta.y));
  } else if(glasses) occlusion = min(1., occlusion + detail.r);
}`;
const fragment = `#version 300 es
precision highp float;
centroid in vec3 pos, nrm, base, tangent;
centroid in float occlusion;
flat in int id;
out vec4 result;
float sat(float a){return clamp(a,0.,1.);}
float sq(float a){return a*a;}
float grain(vec2 p){
  vec3 q = fract(vec3(p.xyx) * vec3(.1031,.1030,.0973));
  q+=dot(q,q.yzx+33.33);
  return fract((q.x+q.y)*q.z);
}
float cloud(vec2 p){
  vec2 i = floor(p), f = fract(p);
  f = f*f*(3.-2.*f);
  return mix(mix(grain(i),grain(i+vec2(1,0)),f.x),
             mix(grain(i+vec2(0,1)),grain(i+vec2(1,1)),f.x),f.y);
}
// Amber inclusions continue around the bevels and down the arms.
vec3 tortoise(vec3 coord){
  vec3 p = coord*vec3(330.,100.,240.) - vec3(165.,50.,200.);
  vec2 q = vec2(p.x-.22*p.y+.58*p.z,p.y+.23*p.x+.19*p.z);
  q = q/vec2(18.,14.) + vec2(13.7,51.2);
  q += .32*vec2(cloud(q*2.6),cloud(q*2.+63.));
  float stain = .64*cloud(q)+.27*cloud(q*2.25+76.)+.09*cloud(q*5.4);
  stain -= .052 + .19*smoothstep(10.,39.,-p.z);
  stain += .062*smoothstep(10.,39.,-p.y);
  stain -= .13*exp(-sq(p.x/12.));
  vec3 shell = mix(vec3(.011,.005,.007),vec3(.094,.016,.006),smoothstep(.37,.636,stain));
  return mix(shell,vec3(.67,.174,.008),smoothstep(.57,.773,stain));
}
float freckles(vec3 p) {
  vec2 uv = (p.xy + vec2(.013,-.951)) * vec2(1347.,1290.);
  vec2 q = mat2(.999,-.036,.036,.999)*uv;
  float cheek = exp(-sq((abs(q.x)-77.)/39.)-sq((q.y+38.)/14.));
  float bridge = exp(-sq(q.x/47.)-sq((q.y+30.)/11.));
  vec2 cell = floor(q/8.);
  vec2 d = fract(q/8.) - .2 - .6*vec2(grain(cell),grain(cell+58.));
  float weight = grain(cell-72.);
  float spot = 1.-smoothstep(.053,.10+.18*weight,length(d));
  return smoothstep(.01,.06,p.z)*(.23*cheek+.14*bridge)*weight*spot;
}
vec3 iris(vec2 uv,float lit){
  vec2 p = uv*2.-1.;
  float r = length(p), theta = atan(p.y,p.x+.00001);
  float threads = sin(theta*40.+sin(25.*r))*sin(61.*theta-3.*r);
  float glow = (.52-.47*p.y-.10*p.x)*(1.+.23*threads);
  vec3 amber = mix(vec3(.034,.009,.003),vec3(.27,.083,.016),glow);
  amber *= (.36+.64*lit)*(1.-.88*smoothstep(.76,.998,r));
  vec3 c = mix(vec3(.006,.003,.004),amber,smoothstep(.586,.627,r));
  c += vec3(.055,.073,.095)*smoothstep(.2,.77,p.y)*lit;
  float key = length(p-vec2(-.32,.36));
  float fill = length(p-vec2(.39,-.36));
  c += vec3(1.5,1.49,1.44)*(1.-smoothstep(.117,.190,key));
  c += vec3(.86,.76,.65)*(1.-smoothstep(.053,.085,fill));
  c += vec3(.12,.09,.07)*exp(-key*key*12.);
  return c;
}
void main(){
  vec3 n = normalize(nrm);
  if(n.z < 0.) n = -n;
  vec3 key = normalize(vec3(-.53,.70,.57));
  vec3 edge = normalize(vec3(.76,.63,-.41));
  vec3 fillLight = normalize(vec3(.8,.18,.6));
  vec3 halfv = normalize(key+vec3(0.,0.,1.));
  bool skin = id==3 || id==16 || id==32 || id==33;
  bool hair = id==4 || id==5 || id==14;
  float wrap = skin ? .46 : .21;
  float direct = sat((dot(key,n)+wrap)/(1.+wrap));
  float fill = sat((dot(fillLight,n)+.32)/1.32);
  float rim = sat(dot(edge,n));
  float ao = 1.-min(.9,occlusion*(skin ? 1.2 : 1.38));
  float sky = n.y*.5+.5;
  float fresnel = pow(1.-sat(n.z),4.);
  float gloss = pow(sat(dot(halfv,n)),19.);
  vec3 lum = vec3(.23,.184,.17) + vec3(.10,.165,.24)*sky
    + vec3(1.,.94,.89)*direct*.92 + vec3(.82,.9,1.)*fill*.24
    + vec3(1.,.94,.84)*rim*rim*.8;
  vec3 color = base*lum*ao;
  float strength = .014;
  float extra = 0.;
  if(skin || id==11){
    float shadow = min(.93,occlusion);
    vec3 trans = 1.-shadow*vec3(.86,.95,1.03);
    float diffuse = dot(n,normalize(vec3(-.77,.57,.44)));
    vec3 soft = clamp((diffuse+vec3(.49,.28,.21))/vec3(1.49,1.28,1.21),0.,1.);
    vec3 radiance = vec3(.123,.086,.092) + vec3(.105,.17,.26)*sky
       + vec3(1.,1.03,1.01)*soft*1.18 + vec3(.85,.96,1.)*fill*.25;
    radiance += vec3(1.,.87,.73)*rim*rim*1.17;
    color = base*radiance*trans;
    color += base*vec3(.22,.1,.056)*sat(-n.y);
    color += vec3(1.,.54,.28)*pow(rim,3.)*ao*sat(.42+.58*fresnel);
    gloss = pow(sat(dot(halfv,n)),29.);
    strength = id==11 ? .012 : .062;
    if (id==3 && pos.y>.89 && pos.y<1.0) {
      color *= (1.-freckles(pos)*vec3(.77,1.23,1.46));
    }
  }
  if(hair){
    float shade = .92;
    if(id==5 || id==4){
      float strand = base.r*6.283185*(id==4 ? 5. : 1.) + .056*sin(base.g*5.+base.r*10.);
      float detail = 1.-smoothstep(.009,.041,fwidth(strand));
      float fibers = .69*sin(67.*strand + sin(24.*strand))+.46*cos(126.*strand+.4*cos(strand*11.))
          + .26*sin(178.*strand-2.)+.23*cos(230.*strand);
      float ripple = cos(strand*14.) + .62*sin(strand*29.+1.3) + detail*fibers;
      shade = (.30+base.b)*(.68+.32*sin(base.g*3.14))*(1.+.145*ripple);
      color = vec3(.048,.016,.008)*shade*lum*ao;

      // Longitudinal highlights run along each swept lock and turn with it.
      vec3 t = normalize(tangent);
      vec3 light = normalize(vec3(-.64,.93,.37));
      float shift = .07+.033*ripple;
      float lobe = abs(dot(t,normalize(light+vec3(0.,0.,1.))));
      float shine = exp(-sq(lobe-shift)*12.)*.038 + exp(-sq(lobe-shift)*43.)*.049;
      color += vec3(1.,.78,.58)*shine*sat(dot(n,light))*(.63+.19*ripple)*shade*ao;
      color += vec3(.42,.194,.082)*ao*pow(rim,3.)*shade;
    }
    strength = (id==14 ? .010 : .019)*shade;
    extra = (id==14 ? .0 : .003)*sq(sat(n.y));
    gloss = pow(sat(dot(halfv,n)),16.);
    color += vec3(.31,.127,.047)*ao*pow(rim,4.);
  }
  if(id==63){
    float stripe = base.r+.53*base.g;
    float reflection = .078*smoothstep(.6,.94,base.g)
      + .061*exp(-sq(stripe-1.17)*59.) + .17*smoothstep(.91,.99,base.b);
    result=vec4(.82,.90,1.,reflection*(.41+.42*(1.-n.z)+1.1*fresnel));
    return;
  }
  if(id==60){
    vec3 acetate = tortoise(base);
    color = acetate * (.42 + .7*lum + .52*rim) * (.48+.52*ao);
    strength = .46;
    gloss = pow(sat(dot(halfv,n)),86.);
    extra = .053*pow(sat(n.y),6.) + .009*sat(n.y+.16);
  }
  if(id==61){
    strength = .46;
    gloss = pow(sat(dot(halfv,n)),39.);
    extra=.08*pow(sat(n.y),5.);
  }
  if(id==42||id==40||id==43){
    float fibers=sin(pos.y*2310.+17.*sin(pos.x*3240.))*cos(pos.z*1890.-pos.x*2100.);
    color*=1.+.105*fibers;
  }
  color+=vec3(1.,.92,.83)*(gloss*strength+extra)*ao;
  color+=vec3(1.,.91,.81)*ao*(.05+rim*rim*.45)*fresnel;
  if(id==17)color=base*mix(vec3(.69,.66,.65),vec3(1.015),direct)*(1.-.50*occlusion);
  if(id==12)color=iris(base.rg,base.b);
  color=min(color,vec3(.81))+.19*(1.-exp(-5.263*max(color-.81,vec3(0.))));
  result=vec4(pow(max(color,vec3(0.)),vec3(1./2.2)),1.);
}`;

async function geometry(url) {
  const response = await fetch(url);
  if (!response.ok) throw Error('Geometry unavailable');
  const stream = response.body.pipeThrough(new DecompressionStream('gzip'));
  const data = await new Response(stream).arrayBuffer();
  const [count, plain, total] = new Uint32Array(data, 0, 3);
  if (count > 65535 || plain > total || data.byteLength !== 12 + count * 16 + total * 2) {
    throw Error('Invalid portrait data');
  }
  const packed = new Uint8Array(data, 12);
  const vertices = new Uint8Array(count * 16);
  for (let j = 0; j < 16; j++) {
    for (let i = 0; i < count; i++) vertices[16 * i + j] = packed[j * count + i];
  }
  const indices = new Uint16Array(data, 12 + vertices.length, total);
  for (let i = 1; i < total; i++) indices[i] += indices[i - 1];
  return { vertices, indices, plain, total };
}

export async function renderer(canvas, url, { closeUp = false, maxScale = 64 } = {}) {
  const gl = canvas.getContext('webgl2', {
    antialias: true, alpha: true, powerPreference: 'low-power'
  });
  if (!gl) throw Error('WebGL unavailable');
  const program = gl.createProgram();
  for (const [type, source] of [[gl.VERTEX_SHADER, vertex], [gl.FRAGMENT_SHADER, fragment]]) {
    const shader = gl.createShader(type);
    gl.shaderSource(shader, source);
    gl.compileShader(shader);
    gl.attachShader(program, shader);
    gl.deleteShader(shader);
  }
  gl.linkProgram(program);
  if (!gl.getProgramParameter(program, gl.LINK_STATUS)) throw Error(gl.getProgramInfoLog(program));
  const { vertices, indices, plain, total } = await geometry(url);
  if (gl.isContextLost()) throw Error('Lost renderer');
  gl.useProgram(program);
  gl.bindBuffer(gl.ARRAY_BUFFER, gl.createBuffer());
  gl.bufferData(gl.ARRAY_BUFFER, vertices, gl.STATIC_DRAW);
  for (const [loc, n, type, normalized, offset] of [
    [0, 3, gl.SHORT, false, 0],
    [1, 3, gl.BYTE, true, 6],
    [2, 1, gl.UNSIGNED_BYTE, false, 9],
    [3, 4, gl.UNSIGNED_BYTE, true, 10],
    [4, 2, gl.UNSIGNED_BYTE, true, 14]
  ]) {
    gl.enableVertexAttribArray(loc);
    gl.vertexAttribPointer(loc, n, type, normalized, 16, offset);
  }
  gl.bindBuffer(gl.ELEMENT_ARRAY_BUFFER, gl.createBuffer());
  gl.bufferData(gl.ELEMENT_ARRAY_BUFFER, indices, gl.STATIC_DRAW);
  gl.enable(gl.DEPTH_TEST);
  gl.blendFuncSeparate(gl.SRC_ALPHA, gl.ONE_MINUS_SRC_ALPHA, gl.ONE, gl.ONE_MINUS_SRC_ALPHA);
  const wearing = gl.getUniformLocation(program, 'glasses');
  const crop = gl.getUniformLocation(program, 'crop');
  const camera = gl.getUniformLocation(program, 'camera');
  const h = 1 / Math.hypot(1, .05), t = .05 * h;
  return (rad, glasses, pixels) => {
    const scale = Math.max(32, Math.min(maxScale, Math.ceil(pixels / 32)));
    const width = closeUp ? pixels : 12 * scale;
    const height = closeUp ? pixels : 29 * scale;
    if (canvas.width !== width || canvas.height !== height) {
      canvas.width = width;
      canvas.height = height;
    }
    const c = Math.cos(rad), s = Math.sin(rad);
    if (closeUp) gl.uniform4f(crop, -.013*c, .978, 5.11, 5.11);
    else gl.uniform4f(crop, 0, 417/752, 752/192, 752/464);
    gl.viewport(0, 0, canvas.width, canvas.height);
    gl.uniformMatrix3fv(camera, false, [c, t*s, -h*s, 0, h, t, s, -t*c, h*c]);
    gl.clear(gl.COLOR_BUFFER_BIT | gl.DEPTH_BUFFER_BIT);
    gl.uniform1i(wearing, glasses ? 1 : 0);
    if (glasses) gl.enable(gl.BLEND);
    else gl.disable(gl.BLEND);
    gl.drawElements(gl.TRIANGLES, glasses ? total : plain, gl.UNSIGNED_SHORT, 0);
  };
}
