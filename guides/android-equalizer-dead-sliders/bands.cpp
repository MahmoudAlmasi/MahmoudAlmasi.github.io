// Which sliders of an equalizer built on Android's DynamicsProcessing do nothing?
// https://mahmoudalmasi.github.io/guides/android-equalizer-dead-sliders/
//
// Runs the effect's own code from Android (DPBase and DPFrequency, unchanged) on a PC. Raises one slider at a time by 6 dB,
// compares the output with the flat setting and measures the level at the slider's own frequency. Prints CSV.
// (c) 2027 Mahmoud Almasi. You may use and change this program freely. Android's code is not included; it is under the Apache License 2.0.
//
// To build it on Linux with g++:
//   git clone --depth 1 --filter=blob:none --sparse https://github.com/LineageOS/android_frameworks_av av
//   git -C av sparse-checkout set media/libeffects/dynamicsproc
//   git clone --depth 1 https://github.com/eigenteam/eigen-git-mirror eigen
//   mkdir -p stub/log stub/android && touch stub/android/log.h
//   printf '#pragma once\n#include <cstddef>\n#include <cstdint>\n#define ALOGV(...)\n#define ALOGW(...)\n#define ALOGE(...)\n' > stub/log/log.h
//   D=av/media/libeffects/dynamicsproc/dsp
//   g++ -O2 -std=c++17 -w -include math.h -Istub -Ieigen -I$D bands.cpp $D/DPFrequency.cpp $D/DPBase.cpp -o bands
//   ./bands > dead-sliders.csv
#include <log/log.h>
#include <algorithm>
#include <cmath>
#include <cstdio>
#include "DPFrequency.h"
#include <sys/param.h>
#include <vector>
#include <cstring>
#include <cstdlib>
#include <string>
using namespace dp_fx;
static size_t block(float ms,int fs){           // same steps as DP_configureVariant
  int32_t d=ms*fs/1000.0f, c=d; if(d<(int32_t)DPFrequency::getMinBockSize()) c=8; else if(!powerof2(d)) c=1<<(32-__builtin_clz(d)); return c; }
struct Fx{ DPFrequency dp; int fs; size_t n;
  Fx(int fs_,float ms,int bands,const float*edges,const float*g,float inDb,bool lim):fs(fs_){
    dp.init(2,true,bands,false,0,false,0,lim); n=block(ms,fs); dp.configure(n,n/2,fs);
    for(int ch=0;ch<2;ch++){ DPChannel*c=dp.getChannel(ch); c->setInputGain(inDb); DPEq*e=c->getPreEq(); e->setEnabled(true);
      for(int b=0;b<bands;b++){ DPEqBand q; q.init(true,edges[b],g[b]); e->setBand(b,q);} 
      if(lim){ DPLimiter l; l.init(true,true,0,1,60,10,-0.3,0); c->setLimiter(l);} } }
  void run(const std::vector<float>&in,std::vector<float>&out,size_t frames){ out.assign(in.size(),0);
    for(size_t k=0;k+frames*2<=in.size();k+=frames*2) dp.processSamples(&in[k],&out[k],frames*2);} };
static double gainAt(int fs,float ms,int bands,const float*edges,const float*g,double f,double*tot=nullptr){
  Fx fx(fs,ms,bands,edges,g,0,false); size_t N=fs*4; std::vector<float> in(N*2),out; double a=0.1;
  for(size_t i=0;i<N;i++) in[2*i]=in[2*i+1]=a*sin(2*M_PI*f*i/fs);
  fx.run(in,out,480); size_t s=fs, e=N-fs/2; e=s+(size_t)(floor((e-s)*f/fs)*fs/f);
  double re=0,im=0,p=0; for(size_t i=s;i<e;i++){double w=2*M_PI*f*i/fs; re+=out[2*i]*sin(w); im+=out[2*i]*cos(w); p+=out[2*i]*out[2*i];}
  double m=e-s; if(tot)*tot=20*log10(sqrt(p/m)/(a/sqrt(2))); return 20*log10(2*sqrt(re*re+im*im)/m/a); }
struct Set{const char*name; std::vector<float> c,e;};
static Set mk(const char*n,std::vector<float> c){ Set s{n,c,{}}; for(size_t i=0;i<c.size();i++) s.e.push_back(i+1<c.size()? sqrtf(c[i]*c[i+1]):(c[i]>=20000?22000.f:20000.f)); return s; }
int main(){
  std::vector<Set> S={
   mk("5",{60,230,910,3600,14000}),
   mk("10",{32,64,125,250,500,1000,2000,4000,8000,16000}),
   mk("15",{25,40,63,100,160,250,400,630,1000,1600,2500,4000,6300,10000,16000}),
   mk("31",{20,25,31.5,40,50,63,80,100,125,160,200,250,315,400,500,630,800,1000,1250,1600,2000,2500,3150,4000,5000,6300,8000,10000,12500,16000,20000})};
  puts("bands,rate_hz,frame_ms,block_samples,step_hz,slider_hz,changes_output,gain_at_slider_db");
  for(auto&s:S) for(int fs:{44100,48000,96000}) for(float ms:{10.f,20.f,40.f,80.f}){
    int B=s.c.size(); size_t n=block(ms,fs); size_t N=65536; std::vector<float> in(2*N),o0,o1; unsigned r=1; 
    for(size_t i=0;i<N;i++){ r=r*1664525u+1013904223u; in[2*i]=in[2*i+1]=((int)r)/2147483648.0*0.1; }
    std::vector<float> z(B,0); { Fx f(fs,ms,B,s.e.data(),z.data(),0,false); f.run(in,o0,480); }
    for(int b=0;b<B;b++){ std::vector<float> g(B,0); g[b]=6; Fx f(fs,ms,B,s.e.data(),g.data(),0,false); f.run(in,o1,480);
      bool ch=memcmp(o0.data(),o1.data(),o0.size()*4)!=0; double q=gainAt(fs,ms,B,s.e.data(),g.data(),s.c[b]);
      printf("%d,%d,%.0f,%zu,%.2f,%g,%s,%.2f\n",B,fs,ms,n,(double)fs/n,s.c[b],ch?"yes":"no",fabs(q)<0.005?0:q); } }
}
