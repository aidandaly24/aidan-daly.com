// The camera and lights match the offline portrait. Render only when an angle changes.
const vertex = `#version 300 es
layout(location=0) in vec3 coords;
layout(location=1) in vec3 normal;
layout(location=2) in float material;
layout(location=3) in vec4 paint;
uniform mat3 camera;
centroid out vec3 pos, nrm, base;
centroid out float occlusion;
flat out int id;
void main(){
  pos = coords / vec3(100000.,50000.,100000.) + vec3(0.,.56,0.);
  vec3 p = camera * pos;
  gl_Position = vec4(p.x*752./192.,(p.y*752.-417.)/464.,-p.z,1.);
  nrm = camera * normal;
  base = paint.rgb * paint.rgb;
  occlusion = paint.a;
  id = int(material);
}`;
const fragment = `#version 300 es
precision highp float;
centroid in vec3 pos, nrm, base;
centroid in float occlusion;
flat in int id;
out vec4 result;
float sat(float a){return clamp(a,0.,1.);}
void main(){
  vec3 n = normalize(nrm);
  if(n.z < 0.) n = -n;
  vec3 key = normalize(vec3(-.53,.70,.57));
  vec3 edge = normalize(vec3(.76,.63,-.41));
  vec3 fillLight = normalize(vec3(.8,.18,.6));
  vec3 halfv = normalize(key+vec3(0.,0.,1.));
  bool skin = id==3 || id==16 || id==32 || id==33;
  bool hair = id>=4 && id<=10;
  bool eye = id==12 || id==13;
  float wrap = skin ? .46 : .21;
  float direct = sat((dot(key,n)+wrap)/(1.+wrap));
  float fill = sat((dot(fillLight,n)+.32)/1.32);
  float rim = sat(dot(edge,n));
  float ao = 1.-min(.9,occlusion*(skin ? 1.2 : 1.38));
  float sky = n.y*.5+.5;
  float fresnel = pow(1.-sat(n.z),4.);
  float gloss = pow(sat(dot(halfv,n)),hair ? 13. : skin ? 24. : 19.);
  vec3 lum = vec3(.23,.184,.17) + vec3(.10,.165,.24)*sky
    + vec3(1.,.94,.89)*direct*.92 + vec3(.82,.9,1.)*fill*.24
    + vec3(1.,.94,.84)*rim*rim*.8;
  vec3 color = base*lum*ao;
  if(skin) color += base*vec3(.17,.042,.022)*occlusion;
  float strength = skin ? .043 : (hair ? .026 : .014);
  if(id==17||id==18||eye){ strength=.012; color*=eye ? 1.1 : 1.07; }
  if(id==60||id==61) strength=.28;
  if(id==42||id==40||id==43){
    float fibers=sin(pos.y*2310.+17.*sin(pos.x*3240.))*cos(pos.z*1890.-pos.x*2100.);
    color*=1.+.105*fibers;
  }
  float extra=hair ? .015*sat(n.y)*sat(n.y) : 0.;
  if(id==60||id==61) extra=.11*pow(sat(n.y),5.);
  color+=vec3(1.,.92,.83)*(gloss*strength+extra)*ao;
  color+=vec3(1.,.91,.81)*ao*(.05+rim*rim*.45)*fresnel;
  if(id==62) color=vec3(1.6);
  color=min(color,vec3(.81))+.19*(1.-exp(-5.263*max(color-.81,vec3(0.))));
  result=vec4(pow(color,vec3(1./2.2)),1.);
}`;

async function geometry(url) {
  const response = await fetch(url);
  if (!response.ok) throw Error('Geometry unavailable');
  const stream = response.body.pipeThrough(new DecompressionStream('gzip'));
  const data = await new Response(stream).arrayBuffer();
  const [count, plain, total] = new Uint32Array(data, 0, 3);
  if (count > 65535 || plain > total || data.byteLength !== 12 + count * 14 + total * 2) {
    throw Error('Invalid portrait data');
  }
  const packed = new Uint8Array(data, 12);
  const vertices = new Uint8Array(count * 14);
  for (let j = 0; j < 14; j++) {
    for (let i = 0; i < count; i++) vertices[14 * i + j] = packed[j * count + i];
  }
  const indices = new Uint16Array(data, 12 + vertices.length, total);
  for (let i = 1; i < total; i++) indices[i] += indices[i - 1];
  return { vertices, indices, plain, total };
}

export async function renderer(canvas, url) {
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
    [3, 4, gl.UNSIGNED_BYTE, true, 10]
  ]) {
    gl.enableVertexAttribArray(loc);
    gl.vertexAttribPointer(loc, n, type, normalized, 14, offset);
  }
  gl.bindBuffer(gl.ELEMENT_ARRAY_BUFFER, gl.createBuffer());
  gl.bufferData(gl.ELEMENT_ARRAY_BUFFER, indices, gl.STATIC_DRAW);
  gl.enable(gl.DEPTH_TEST);
  const camera = gl.getUniformLocation(program, 'camera');
  const h = 1 / Math.hypot(1, .05), t = .05 * h;
  return (rad, glasses, pixels) => {
    const scale = Math.max(32, Math.min(64, Math.ceil(pixels / 32)));
    if (canvas.width !== 12 * scale) {
      canvas.width = 12 * scale;
      canvas.height = 29 * scale;
    }
    const c = Math.cos(rad), s = Math.sin(rad);
    gl.viewport(0, 0, canvas.width, canvas.height);
    gl.uniformMatrix3fv(camera, false, [c, t*s, -h*s, 0, h, t, s, -t*c, h*c]);
    gl.clear(gl.COLOR_BUFFER_BIT | gl.DEPTH_BUFFER_BIT);
    gl.drawElements(gl.TRIANGLES, glasses ? total : plain, gl.UNSIGNED_SHORT, 0);
  };
}
