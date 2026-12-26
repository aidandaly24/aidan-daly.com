// Bake object-space occlusion into the mesh. Lighting runs in the WebGL shader.
#include <algorithm>
#include <cmath>
#include <cstdio>
#include <cstdlib>
#include <vector>
using namespace std;
struct V {
 float x,y,z;
 V operator-(V q)const{return {x-q.x,y-q.y,z-q.z};}
 V operator*(float t)const{return {x*t,y*t,z*t};}
 float dot(V b)const{return x*b.x+y*b.y+z*b.z;}
 V cross(V b)const{return {y*b.z-z*b.y,z*b.x-x*b.z,x*b.y-y*b.x};}
 V unit()const{return *this*(1.f/sqrtf(dot(*this)+1e-20f));}
};
struct Vertex {V p,n,c;float mat;};
struct Tri {int a,b,c;};
struct Cam {
 V u,w,f;float scale,cx,cy;
 Cam(V dir,int W,float size,float y):f(dir.unit()),scale(size),cx(.5f*W),cy(y) {
   u=V{0,1,0}.cross(f).unit();w=u.cross(f);
 }
 V project(V p)const{return {cx+u.dot(p)*scale,cy+w.dot(p)*scale,f.dot(p)};}
};
vector<Vertex> verts;
vector<Tri> tris;
vector<float> occ;
inline float sat(float t){return min(1.f,max(0.f,t));}
inline float sq(float t){return t*t;}
void raster(const vector<V>& p,int W,int H,vector<float>& depth){
 for(const auto& tri:tris){
   if (verts[tri.a].mat == 63) continue; // transparent lenses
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
     depth[k]=z;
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
   Cam cam({x*cosf(theta),y,x*sinf(theta)},size,size*.79f,size*.5f);
   for(int k=0;k<(int)p.size();k++)p[k]=cam.project(verts[k].p-V{0,.56f,0});
   fill(z.begin(),z.end(),-10.f);
   raster(p,size,size,z);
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
int main(int argc,char**argv){
 if(argc!=2 || atoi(argv[1])<1)return 1;
 FILE* input=fopen("figure.bin","rb");
 int nv,nt;
 if(!input || fread(&nv,4,1,input)!=1 || fread(&nt,4,1,input)!=1 || nv<=0 || nt<=0)return 1;
 verts.resize(nv);tris.resize(nt);
 if(fread(verts.data(),sizeof(Vertex),nv,input)!=verts.size() ||
    fread(tris.data(),sizeof(Tri),nt,input)!=tris.size())return 1;
 fclose(input);
 bake(atoi(argv[1]));
 FILE* o=fopen("occ.bin","wb");
 if(!o || fwrite(occ.data(),sizeof(float),occ.size(),o)!=occ.size())return 1;
 return fclose(o)!=0;
}
