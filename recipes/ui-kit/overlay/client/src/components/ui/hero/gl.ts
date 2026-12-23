// Web only: the grain glow, a WebGL shader with slow soft color pools and film grain.
// Imported by effects.web.tsx alone, so native bundles never contain WebGL code.

const VERTEX = 'attribute vec2 p;void main(){gl_Position=vec4(p,0.,1.);}';
const FRAGMENT = `precision mediump float;uniform vec2 r;uniform float t;uniform vec3 a,b,c;
float h(vec2 p){return fract(sin(dot(p,vec2(12.9898,78.233)))*43758.5453);}
float n(vec2 p){vec2 i=floor(p),f=fract(p);f=f*f*(3.-2.*f);return mix(mix(h(i),h(i+vec2(1,0)),f.x),mix(h(i+vec2(0,1)),h(i+1.),f.x),f.y);}
void main(){vec2 u=gl_FragCoord.xy/r;vec2 q=u*vec2(r.x/r.y,1.);
float m=n(q*1.6+vec2(t*.05,-t*.04))*.6+n(q*3.2-vec2(t*.03,t*.06))*.4;
float g1=smoothstep(.75,0.,distance(u,vec2(.25+.08*sin(t*.2),.85)));
float g2=smoothstep(.8,0.,distance(u,vec2(.8,.25+.06*cos(t*.17))));
vec3 col=c+a*g1*.55*m+b*g2*.45*m;
col+=(h(gl_FragCoord.xy+t)-.5)*.07;
gl_FragColor=vec4(col,1.);}`;

export type Rgb = [number, number, number];

/** Returns a draw function, or null when the browser has no WebGL (the CSS gradient below then shows). */
export function grainShader(canvas: HTMLCanvasElement, colors: { a: Rgb; b: Rgb; ground: Rgb }, fit: () => void) {
  const gl = canvas.getContext('webgl', { premultipliedAlpha: false });
  if (!gl) return null;
  const shader = (type: number, source: string) => {
    const s = gl.createShader(type);
    if (!s) return null;
    gl.shaderSource(s, source);
    gl.compileShader(s);
    return s;
  };
  const vs = shader(gl.VERTEX_SHADER, VERTEX);
  const fs = shader(gl.FRAGMENT_SHADER, FRAGMENT);
  const program = gl.createProgram();
  if (!vs || !fs || !program) return null;
  gl.attachShader(program, vs);
  gl.attachShader(program, fs);
  gl.linkProgram(program);
  if (!gl.getProgramParameter(program, gl.LINK_STATUS)) return null;
  gl.useProgram(program);
  gl.bindBuffer(gl.ARRAY_BUFFER, gl.createBuffer());
  gl.bufferData(gl.ARRAY_BUFFER, new Float32Array([-1, -1, 1, -1, -1, 1, 1, 1]), gl.STATIC_DRAW);
  const loc = gl.getAttribLocation(program, 'p');
  gl.enableVertexAttribArray(loc);
  gl.vertexAttribPointer(loc, 2, gl.FLOAT, false, 0, 0);
  const u = (name: string) => gl.getUniformLocation(program, name);
  gl.uniform3fv(u('a'), colors.a);
  gl.uniform3fv(u('b'), colors.b);
  gl.uniform3fv(u('c'), colors.ground);
  return (t: number) => {
    fit();
    gl.viewport(0, 0, canvas.width, canvas.height);
    gl.uniform2f(u('r'), canvas.width, canvas.height);
    gl.uniform1f(u('t'), t);
    gl.drawArrays(gl.TRIANGLE_STRIP, 0, 4);
  };
}
