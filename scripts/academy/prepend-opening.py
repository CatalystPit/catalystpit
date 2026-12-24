#!/usr/bin/env python3
"""Add an approved spoken-title intro to an existing static-slide lesson without regenerating its teaching track.
Input: catalog, technically verified body MP4/manifest/SRT, independently generated intro WAV + timed manifest.
All prior video/audio packets are stream-copied; captions are shifted and the title caption added.
"""
import argparse,json,math,re,subprocess,tempfile,wave,hashlib,os
from pathlib import Path
from concurrent.futures import ThreadPoolExecutor
from PIL import Image,ImageDraw
import numpy as np
from render import W,H,BG,INK,MUTED,GREEN,LINE,PANEL,draw_text,box,multiline,centered,stamp,measure,wrap,font

def run(cmd):
 p=subprocess.run(cmd,stdout=subprocess.PIPE,stderr=subprocess.PIPE,text=True)
 if p.returncode:raise RuntimeError(p.stderr[-2500:] or f"Command failed with {p.returncode}")
 return p.stdout

def ff(*args):
 return run(['ffmpeg','-hide_banner','-loglevel','error','-nostdin','-y',*map(str,args)])

def probe(path):
 return json.loads(run(['ffprobe','-v','error','-show_streams','-show_format','-of','json',str(path)]))

def get_streams(path):
 p=probe(path);return {s['codec_type']:s for s in p['streams']},float(p['format']['duration'])

def opening_text(lesson):
 title=lesson['title'];return title+('' if title.endswith(('.', '?','!')) else '.')+' Welcome to Catalyst Pit Academy.'

def title_card(lesson):
 im=Image.new('RGB',(W,H),BG);d=ImageDraw.Draw(im)
 d.rectangle((0,0,W,8),fill=GREEN)
 draw_text(d,70,50,'CATALYST PIT',35,INK,True)
 draw_text(d,70,100,'ACADEMY',23,GREEN,True)
 box(d,(980,54,1210,112),fill=PANEL,outline=LINE,r=9)
 centered(d,1095,71,f'LESSON {lesson["number"]:02d} / 20',205,20,GREEN,True)
 d.line((70,154,1210,154),fill=LINE,width=2)
 d.rectangle((70,228,79,440),fill=GREEN)
 title=lesson['title'];sz=65;lines=wrap(d,title,sz,1060,True)
 while (len(lines)>3 or any(measure(d,line,sz,True)>1060 for line in lines)) and sz>40:
  sz-=1;lines=wrap(d,title,sz,1060,True)
 assert len(lines)<=3 and all(measure(d,line,sz,True)<=1060 for line in lines)
 lh=int(sz*1.2);y=334-int((len(lines)*lh)/2)
 for i,line in enumerate(lines):draw_text(d,108,y+i*lh,line,sz,INK,True)
 d.line((70,580,1210,580),fill=LINE,width=2)
 draw_text(d,70,620,'Stock market education • Learn with evidence',25,MUTED)
 draw_text(d,70,660,'Education only • Not investment recommendations',18,MUTED)
 return im

def ms(value):
 h,m,s,n=map(int,re.split('[:,]',value));return (h*3600+m*60+s)*1000+n

def shiftsrt(source,out,title,offset):
 data=source.read_text(encoding='utf-8').strip().split('\n\n');bits=['1',f'{stamp(.05)} --> {stamp(offset-.15)}',title,'']
 for i,part in enumerate(data,2):
  _,time,*content=part.splitlines();a,b=(ms(v)/1000 for v in time.split(' --> '));bits.extend([str(i),f'{stamp(a+offset)} --> {stamp(b+offset)}',*content,''])
 out.write_text('\n'.join(bits),encoding='utf-8')
 # Confirm exact original caption content, offset and added first caption.
 new=out.read_text().strip().split('\n\n');assert len(new)==len(data)+1
 for old,shifted in zip(data,new[1:]):
  n0,t0,*words0=old.splitlines();n1,t1,*words1=shifted.splitlines();assert words0==words1
  assert all(abs(ms(b)-ms(a)-round(offset*1000))<=1 for a,b in zip(t0.split(' --> '),t1.split(' --> ')))

def waveform_source(path, trim_seconds):
 with wave.open(str(path),'rb') as f:
  sr=f.getframerate();ch=f.getnchannels();assert f.getsampwidth()==2
  frames=min(round(trim_seconds*sr),f.getnframes());samples=np.frombuffer(f.readframes(frames),dtype='<i2').astype(np.float32).reshape(-1,ch)/32768
 assert len(samples)/sr>=trim_seconds-.03 and float(np.max(np.abs(samples)))<1
 frame=max(1,round(sr*.05));energies=np.array([np.sqrt(np.mean(samples[i:i+frame]**2)) for i in range(0,len(samples),frame)])
 assert np.max(energies)>.01 and np.sqrt(np.mean(samples**2))>.003
 # Check ending is quiet enough to join cleanly. The cutoff is in the planned pause after spoken words.
 # This does not verify the spoken words, which still require listening.
 threshold=max(10**(-48/20),float(np.max(energies))*.06)
 active=np.flatnonzero(energies>threshold)
 assert len(active)>0 and active[0]*.05<1.3 and (active[-1]+1)*.05>trim_seconds*.42
 return {'sourceRmsDb':round(20*math.log10(float(np.sqrt(np.mean(samples**2)))),1),'sourcePeakDb':round(20*math.log10(float(np.max(np.abs(samples)))),1),'lastActiveSecondsApprox':round(min(trim_seconds,(active[-1]+1)*.05),2),'firstActiveSecondsApprox':round(active[0]*.05,2)}

def packet_hashes(file,kind):
 v=json.loads(run(['ffprobe','-v','error','-select_streams',kind,'-show_packets','-show_data_hash','sha256','-show_entries','packet=data_hash','-of','json',str(file)]))
 return [p['data_hash'] for p in v['packets']]

def check_body_audio_preserved(original,revised):
 a=packet_hashes(original,'a:0');b=packet_hashes(revised,'a:0')
 # A muxer can exclude an AAC preroll packet at the edit-list boundary; allow only that
 # first packet, and otherwise require the entire old track as an identical suffix.
 assert b[-len(a):]==a or b[-(len(a)-1):]==a[1:],'Body narration packet content changed'
 return len(a)

def parse_rate(rate):
 a,b=map(int,rate.split('/'));return a/b

def make_one(lesson,old,out,intros):
 slug=lesson['slug'];base=f'{lesson["number"]:02d}_{slug}';m=json.loads((old/(base+'.json')).read_text());intro=json.loads((intros/(slug+'.json')).read_text());orig=old/m['video'];assert orig.stat().st_size==m['sizeBytes']
 src=Path(intro['source']);D=float(intro['seconds']);quality=waveform_source(src,D);s,d=get_streams(orig);v=s['video'];a=s['audio'];assert v['codec_name']=='h264' and a['codec_name']=='aac' and (v['width'],v['height'])==(1280,720) and a['sample_rate']=='48000' and a['channels']==2
 fps=parse_rate(v['r_frame_rate']);timescale=int(v['time_base'].split('/')[1]);duration=math.ceil(D*fps-1e-6)/fps
 assert duration-D<.55 and duration>=D-.0001
 out.mkdir(parents=True,exist_ok=True);cover=out/m['cover'];title_card(lesson).save(cover);srt=out/m['captions'];display=opening_text(lesson);shiftsrt(old/m['captions'],srt,display,duration)
 with tempfile.TemporaryDirectory(prefix='academy-title-') as td0:
  td=Path(td0);intro_wav=td/'opening.wav';opening=td/'opening.mp4';body=td/'body.mp4';join=td/'join.txt';target=out/m['video']
  # Keep the full spoken title; apply only very short boundary fades and leave a quiet beat.
  f=f'afade=t=in:st=0:d=0.025,afade=t=out:st={max(0,D-.05):.3f}:d=0.05,loudnorm=I=-18:TP=-1.5:LRA=11,aresample=48000,apad=pad_dur={duration-D+.05:.4f},atrim=duration={duration:.6f}'
  ff('-t',f'{D:.4f}','-i',src,'-af',f,'-ac','2','-ar','48000','-c:a','pcm_s16le',intro_wav)
  ff('-loop','1','-framerate',v['r_frame_rate'],'-i',cover,'-i',intro_wav,'-t',f'{duration:.6f}','-map','0:v','-map','1:a','-c:v','libx264','-preset','ultrafast','-crf','21','-pix_fmt','yuv420p','-profile:v','baseline','-threads','2','-video_track_timescale',timescale,'-c:a','aac','-b:a','144k','-ar','48000','-ac','2','-movflags','+faststart',opening)
  ff('-i',orig,'-map','0:v:0','-map','0:a:0','-c','copy','-video_track_timescale',timescale,body)
  join.write_text(f"file '{opening}'\nduration {duration:.6f}\nfile '{body}'\n")
  ff('-f','concat','-safe','0','-i',join,'-i',srt,'-map','0:v:0','-map','0:a:0','-map','1:s:0','-c:v','copy','-c:a','copy','-c:s','mov_text','-metadata:s:s:0','language=eng','-movflags','+faststart',target)
  revised,newd=get_streams(target);assert revised['video']['codec_name']=='h264' and revised['audio']['codec_name']=='aac' and revised['subtitle']['codec_name']=='mov_text'
  assert abs(newd-(d+duration))<=.6,(slug,newd,d,duration)
  assert abs(float(revised['video']['duration'])-float(revised['audio']['duration']))<=.6
  packets=check_body_audio_preserved(orig,target)
  # Decode full video and audio to catch any mid-stream parameter or concatenation break.
  ff('-i',target,'-map','0:v:0','-map','0:a:0','-f','null','-')
  outm={**m,'durationSeconds':round(newd,2),'sizeBytes':target.stat().st_size,'sceneStarts':[0]+[round(x+duration,2)for x in m['sceneStarts']], 'opening':{'text':display,'spokenScript':intro['spoken'],'durationSeconds':round(duration,3),'sourceTrimSeconds':D,**quality,'preservedBodyAudioPackets':packets},'captionTiming':'script-based, reviewer should confirm pronunciation and alignment'}
  (out/(base+'.json')).write_text(json.dumps(outm,indent=2),encoding='utf-8')
  print(f'{base}: title opening {duration:.2f}s; total {newd:.2f}s; {packets} original audio packets retained; decode PASS',flush=True)
  return outm

def main():
 p=argparse.ArgumentParser();p.add_argument('catalog',type=Path);p.add_argument('old',type=Path);p.add_argument('intros',type=Path);p.add_argument('out',type=Path);p.add_argument('--only');p.add_argument('--workers',type=int,default=4);p.add_argument('--wait',action='store_true');args=p.parse_args();lessons=json.loads(args.catalog.read_text())['lessons'];lessons=[l for l in lessons if not args.only or l['slug']==args.only]
 def work(l):
  import time
  record=args.out/f'{l["number"]:02d}_{l["slug"]}.json'
  if record.exists():
   m=json.loads(record.read_text());assert (args.out/m['video']).stat().st_size==m['sizeBytes'] and m.get('opening');return m
  if args.wait:
   while not (args.intros/f'{l["slug"]}.json').exists():time.sleep(3)
  return make_one(l,args.old,args.out,args.intros)
 with ThreadPoolExecutor(max_workers=args.workers) as g:results=list(g.map(work,lessons))
 if not args.only:(args.out/'video-manifest.json').write_text(json.dumps(results,indent=2),encoding='utf-8')
if __name__=='__main__':main()
