#include "zerotts.h"
#include <chrono>
#include <cstdint>
#include <cstdlib>
#include <fstream>
#include <iostream>
#include <sstream>
#include <string>
#include <vector>
struct Rng {
  uint32_t s=1234;
  float next() { s+=0x6d2b79f5u; uint32_t t=s; t=(t^(t>>15))*(t|1u); t^=t+(t^(t>>7))*(t|61u); return (float)((double)(t^(t>>14))/4294967296.0); }
};
int main(int argc,char**argv) {
  if(argc!=4 && argc!=5) return 2;
  std::ifstream f(argv[2],std::ios::binary|std::ios::ate);
  if(!f) return 3;
  auto len=f.tellg(); if(len<=0 || len%sizeof(float)) return 3;
  std::vector<float> voice((size_t)len/sizeof(float)); f.seekg(0); f.read((char*)voice.data(),len);
  auto* ctx=zerotts_init_from_file(argv[1],atoi(argv[3])); if(!ctx) return 4;
  auto* hp=zerotts_hparams_of(ctx); int K=hp->num_codebooks;
  if(voice.size()!=(size_t)hp->n_voice_queries*hp->d_model){zerotts_free(ctx);return 5;}
  zerotts_context *uncond=nullptr; std::vector<float> nullvoice(voice.size());
  if(argc==5){std::ifstream n(argv[4],std::ios::binary);if(!n.read((char*)nullvoice.data(),nullvoice.size()*sizeof(float)))return 6;uncond=zerotts_init_from_file(argv[1],atoi(argv[3]));if(!uncond)return 7;}
  zerotts_sampling sp; zerotts_sampling_defaults(&sp);
  std::cout<<"{\"ready\":true}"<<std::endl;
  std::string line;
  while(std::getline(std::cin,line)){
    if(line=="QUIT") break;
    std::istringstream in(line); std::vector<int32_t> ids; int32_t x;
    while(in>>x)ids.push_back(x);
    if(ids.empty() || ids.size()>512 || zerotts_begin(ctx,ids.data(),(int)ids.size(),voice.data()) || (uncond && zerotts_begin(uncond,ids.data(),(int)ids.size(),nullvoice.data()))){std::cout<<"{\"error\":\"begin\"}"<<std::endl;continue;}
    Rng rng; std::vector<int32_t> codes(K);std::vector<float> au(K);bool ok=true;
    for(int t=0;t<1500;t++){
      float cu=rng.next();for(auto& a:au)a=rng.next(); int eoa=0;
      if(uncond ? zerotts_frame_cfg(ctx,uncond,1.5f,t<4,&sp,cu,au.data(),codes.data(),&eoa) : zerotts_frame(ctx,t<4,&sp,cu,au.data(),codes.data(),&eoa)){ok=false;break;}
      std::cout<<"[";for(int k=0;k<K;k++){if(k)std::cout<<",";std::cout<<codes[k];}std::cout<<"]"<<std::endl;
      if(eoa)break;
      if(zerotts_advance(ctx,codes.data(),t) || (uncond && zerotts_advance(uncond,codes.data(),t))){ok=false;break;}
    }
    std::cout<<(ok?"{\"done\":true}":"{\"error\":\"generate\"}")<<std::endl;
  }
  zerotts_free(uncond);
  zerotts_free(ctx);
}
