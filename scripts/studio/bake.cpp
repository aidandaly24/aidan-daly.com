// Turntable baker. Orthographic projection, object-space occlusion and soft studio lights.
#include <algorithm>
#include <cmath>
#include <cstdio>
#include <cstdlib>
#include <vector>
#include <string>
using namespace std;
struct V {
 float x,y,z;
 V operator+(V q)const{return {x+q.x,y+q.y,z+q.z};}
 V operator-(V q)const{return {x-q.x,y-q.y,z-q.z};}
 V operator*(float t)const{return {x*t,y*t,z*t};}
 V operator*(V t)const{return {x*t.x,y*t.y,z*t.z};}
 float dot(V b)const{return x*b.x+y*b.y+z*b.z;}
 V cross(V b)const{return {y*b.z-z*b.y,z*b.x-x*b.z,x*b.y-y*b.x};}
 V unit()const{return *this*(1.f/sqrtf(dot(*this)+1e-20f));}
};
struct Vertex {V p,n,c;float mat;};
struct Tri {int a,b,c;};
struct Cam {
 V u,w,f;float scale,cx,cy;
 Cam(V dir,int W,int H,float size,float y):f(dir.unit()),scale(size),cx(.5f*W),cy(y) {
   u=V{0,1,0}.cross(f).unit();w=u.cross(f);
 }
 V project(V p)const{return {cx+u.dot(p)*scale,cy+w.dot(p)*scale,f.dot(p)};}
 V normal(V n)const{return {u.dot(n),-w.dot(n),f.dot(n)};}
};
vector<Vertex> verts;
vector<Tri> tris;
vector<float> occ;
inline float sat(float t){return min(1.f,max(0.f,t));}
inline float sq(float t){return t*t;}
template<class F> void raster(const vector<V>& p,int W,int H,vector<float>& depth,F shader){
 for(const auto& tri:tris){
   V a=p[tri.a],b=p[tri.b],c=p[tri.c];
   int loX=max(0,(int)ceilf(min({a.x,b.x,c.x}))),hiX=min(W-1,(int)max({a.x,b.x,c.x}));
   int loY=max(0,(int)ceilf(min({a.y,b.y,c.y}))),hiY=min(H-1,(int)max({a.y,b.y,c.y}));
   if(hiX<loX||hiY<loY)continue;
   V d=b-a,e=c-a;
   float det=d.x*e.y-d.y*e.x;
   if(fabsf(det)<1e-8f)continue;
   float dx=e.y/det,dy=-e.x/det,ex=-d.y/det,ey=d.x/det;
   for(int y=loY;y<=hiY;y++){
    float i=(loX-a.x)*dx+(y-a.y)*dy,j=(loX-a.x)*ex+(y-a.y)*ey;
    for(int x=loX;x<=hiX;x++,i+=dx,j+=ex){
     if(i<-.00001f||j<-.00001f||i+j>1.00001f)continue;
     float z=a.z+i*d.z+j*e.z;
     int k=y*W+x;
     if(depth[k]>=z)continue;
     depth[k]=z;shader(k,tri,1-i-j,i,j);
    }
   }
 }
}
void bake(int samples){
 int size=1500;
 vector<float> sum(verts.size());
 occ.resize(verts.size());
 #pragma omp parallel
 {
 vector<V> p(verts.size());
 vector<float> z(size*size),a(verts.size()),b(verts.size());
 #pragma omp for schedule(static)
 for(int s=0;s<samples;s++){
   float theta=s*2.39996323f,y=(s+.5f)*2/samples-1,x=sqrtf(1.f-y*y);
   Cam cam({x*cosf(theta),y,x*sinf(theta)},size,size,size*.79f,size*.5f);
   for(int k=0;k<(int)p.size();k++)p[k]=cam.project(verts[k].p-V{0,.56f,0});
   fill(z.begin(),z.end(),-10.f);
   raster(p,size,size,z,[](int,Tri,float,float,float){});
   for(int k=0;k<(int)p.size();k++){
     float dot=cam.f.dot(verts[k].n);
     if(dot<=0)continue;
     V t=p[k];int ix=roundf(t.x),iy=roundf(t.y);
     if(ix<0||iy<0||ix>=size||iy>=size)continue;
     float gap=z[iy*size+ix]-t.z;
     float weight=dot*(1.f+cam.f.y*.58f);
     a[k]+=weight;
     if(gap>0.0009f/(dot+.05f))b[k]+=weight/(1.f+sq(gap*8));
   }
 }
 #pragma omp critical
 for(size_t k=0;k<p.size();k++){sum[k]+=a[k];occ[k]+=b[k];}
 }
 for(int i=0;i<(int)occ.size();i++)occ[i]=sat(occ[i]/(sum[i]+.0001f));
}
float light(float t){return powf(sat(t),1.f/2.2f);}
unsigned char encode(float t){
 if(t>.81f)t=.81f+.19f*(1.f-expf(-5.263f*(t-.81f)));
 return (unsigned char)(255*light(t)+.5f);
}
const V key=V{-.53f,.70f,.57f}.unit(),edge=V{.76f,.63f,-.41f}.unit(),fillLight=V{.8f,.18f,.6f}.unit(),halfv=(key+V{0,0,1}).unit();
V shade(V n,V color,float o,int id,V pos){
 bool skin=id==3||id==16||id==32||id==33, hair=id>=4&&id<=10, eye=id==12||id==13;
 float wrap=skin?.46f:.21f;
 float direct=sat((key.dot(n)+wrap)/(1+wrap));
 float fill=sat((fillLight.dot(n)+.32f)/1.32f);
 float rim=sat(edge.dot(n));
 float ao=1.f-min(.9f,o*(skin?1.2f:1.38f));
 float sky=n.y*.5f+.5f;
 float fresnel=sq(sq(1-sat(n.z)));
 float gloss=powf(sat(halfv.dot(n)),hair?13:skin?24:19);
 V lum=V{.23f,.184f,.17f}+V{.10f,.165f,.24f}*sky
       +V{1.f,.94f,.89f}*(direct*.92f)+V{.82f,.9f,1.f}*(fill*.24f)
       +V{1.f,.94f,.84f}*(rim*rim*.8f);
 V out=color*lum*ao;
 if(skin)out=out+color*V{.17f,.042f,.022f}*o;
 float strength=skin?.043f:(hair?.026f:.014f);
 if(id==17||id==18||eye){strength=.012f;out=out*(eye?1.1f:1.07f);}
 if(id==60||id==61)strength=.28f;
 if(id==42 || id==40 || id==43){
    float fibers=sinf(pos.y*2310.f+17.f*sinf(pos.x*3240.f))*cosf(pos.z*1890.f-pos.x*2100.f);
    out=out*(1.f+.105f*fibers);
 }
 if(id==62)return {1.6f,1.6f,1.6f};
 float extra=hair?(.015f*sat(n.y)*sat(n.y)):.0f;
 if(id==60||id==61)extra=.11f*powf(sat(n.y),5);
 out=out+V{1,.92f,.83f}*((gloss*strength+extra)*ao);
 out=out+V{1,.91f,.81f}*(ao*(.05f+rim*rim*.45f)*fresnel);
 return out;
}
void render(int frame,int count,int scale,float cameraTilt,float size,float bottom){
 int W=384*scale,H=928*scale;
 float phi=-frame*6.28318530718f/count;
 Cam cam({sinf(phi),cameraTilt,cosf(phi)},W,H,size*scale,bottom*scale-.5f);
 cam.cx-=.5f;
 vector<V> pos(verts.size()),norm(verts.size());
 for(int i=0;i<(int)verts.size();i++){pos[i]=cam.project(verts[i].p);norm[i]=cam.normal(verts[i].n);}
 vector<unsigned char> rgba(W*H*4);
 vector<float> z(W*H,-10.f);
 raster(pos,W,H,z,[&](int idx,Tri f,float u,float v,float w){
  V n=(norm[f.a]*u+norm[f.b]*v+norm[f.c]*w).unit();
  if(n.z<0)n=n*(-1.f);
  auto &a=verts[f.a],&b=verts[f.b],&c=verts[f.c];
  auto out=shade(n,a.c*u+b.c*v+c.c*w,u*occ[f.a]+v*occ[f.b]+w*occ[f.c],(int)a.mat,a.p*u+b.p*v+c.p*w);
  unsigned char* p=&rgba[idx*4];p[0]=encode(out.x);p[1]=encode(out.y);p[2]=encode(out.z);p[3]=255;
 });
 string fname="view"+to_string(frame)+".rgba";
 FILE *f=fopen(fname.c_str(),"wb");fwrite(rgba.data(),1,rgba.size(),f);fclose(f);
}
int main(int argc,char**argv){
 FILE* input=fopen("figure.bin","rb");
 int nv,nt;fread(&nv,4,1,input);fread(&nt,4,1,input);verts.resize(nv);tris.resize(nt);
 fread(verts.data(),sizeof(Vertex),nv,input);fread(tris.data(),sizeof(Tri),nt,input);fclose(input);
 bake(atoi(argv[1]));
 FILE* o=fopen("occ.bin","wb");
 fwrite(occ.data(),sizeof(float),occ.size(),o);
 fclose(o);
 #pragma omp parallel for schedule(dynamic)
 for(int j=6;j<argc;j++)render(atoi(argv[j]),144,atoi(argv[2]),atof(argv[3]),atof(argv[4]),atof(argv[5]));
}
