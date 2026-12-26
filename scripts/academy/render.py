#!/usr/bin/env python3
"""Offline review video exporter. No service calls; input is approved narrator WAVs + catalog JSON.
Run export.mjs > catalog.json, supply private narration manifest directory and review output.
Requires existing Pillow, NumPy, ffmpeg/ffprobe. Original source WAVs remain untouched.
"""
import argparse, json, math, os, re, subprocess, tempfile, wave
from concurrent.futures import ThreadPoolExecutor
from pathlib import Path
import numpy as np
from PIL import Image, ImageDraw, ImageFont

W,H=1280,720
BG='#0b1119'; PANEL='#141f2b'; INK='#f3f6f7'; MUTED='#bccbd6'; GREEN='#36df9a'; BLUE='#82b9fa'; AMBER='#ffd28b'; LINE='#334657'
FONTS=Path('/usr/share/fonts/truetype/dejavu')
def font(sz,b=False):return ImageFont.truetype(str(FONTS/('DejaVuSans'+('-Bold' if b else '')+'.ttf')),sz)
def box(d,xy,fill=PANEL,outline=None,r=16,w=2):d.rounded_rectangle(xy,radius=r,fill=fill,outline=outline,width=w)
def draw_text(d,x,y,s,sz=30,col=INK,b=False):d.text((int(x),int(y)),str(s),font=font(sz,b),fill=col)
def measure(d,s,sz,b=False):return d.textlength(str(s),font=font(sz,b))
def wrap(d,s,sz,width,b=False):
 words=str(s).split(); out=[]; line=''
 for word in words:
  q=(line+' '+word).strip()
  if line and measure(d,q,sz,b)>width:out.append(line);line=word
  else:line=q
 if line:out.append(line)
 return out
def fitted(d,s,width,maxsz=34,minsz=20,b=False):
 for sz in range(maxsz,minsz-1,-1):
  if measure(d,s,sz,b)<=width:return sz
 return minsz
def multiline(d,x,y,s,width,sz=27,col=MUTED,b=False,maxlines=3,lineheight=1.32):
 while True:
  lines=wrap(d,s,sz,width,b)
  if len(lines)<=maxlines:break
  sz-=1
  if sz<17:raise ValueError(f'text too long: {s}')
 for i,line in enumerate(lines):
  if measure(d,line,sz,b)>width+1:raise ValueError(f'line overflow: {line}')
  draw_text(d,x,y+i*int(sz*lineheight),line,sz,col,b)
 return y+len(lines)*int(sz*lineheight)
def arrow(d,x1,y,x2,c=GREEN):
 d.line((x1,y,x2,y),fill=c,width=5);d.polygon([(x2,y),(x2-14,y-9),(x2-14,y+9)],fill=c)
def centered(d,cx,y,s,width,sz=25,col=INK,b=False,maxlines=2):
 lines=wrap(d,s,sz,width,b)
 while len(lines)>maxlines:
  sz-=1;lines=wrap(d,s,sz,width,b)
  if sz<16:raise ValueError(s)
 for i,l in enumerate(lines):draw_text(d,cx-measure(d,l,sz,b)/2,y+i*int(sz*1.3),l,sz,col,b)

def template(lesson,scene):
 title,kind,data=lesson['visuals'][scene]
 im=Image.new('RGB',(W,H),BG);d=ImageDraw.Draw(im)
 d.rectangle((0,0,W,8),fill=GREEN)
 draw_text(d,50,31,'CATALYST PIT',31,INK,True);draw_text(d,50,74,'ACADEMY',20,GREEN,True)
 box(d,(1000,31,1230,91),r=12);centered(d,1115,47,f'LESSON {lesson["number"]:02d}',205,24,GREEN,True)
 draw_text(d,50,113,lesson['title'],fitted(d,lesson['title'],1180,43,30,True),INK,True)
 d.line((50,173,1230,173),fill=LINE,width=2)
 multiline(d,50,195,title,1180,39,INK,True,2,1.05)
 y0=284; y1=603
 if kind=='flow':
  n=len(data);gap=42;bw=(1180-gap*(n-1))/n
  for i,(label,sub) in enumerate(data):
   x=50+i*(bw+gap);box(d,(x,y0+34,x+bw,y1-37))
   centered(d,x+bw/2,y0+76,label,bw-36,36,GREEN,True)
   centered(d,x+bw/2,y0+150,sub,bw-44,28,INK,False,3)
   if i<n-1:arrow(d,x+bw+5,(y0+y1)//2,x+bw+gap-5)
 elif kind=='cards':
  n=len(data);gap=20;bw=(1180-gap*(n-1))/n
  for i,(lab,highlight,desc) in enumerate(data):
   x=50+i*(bw+gap);box(d,(x,y0,x+bw,y1))
   multiline(d,x+24,y0+32,lab,bw-48,23,MUTED,True,2)
   end=multiline(d,x+24,y0+100,highlight,bw-48,35,GREEN,True,2)
   multiline(d,x+24,max(y0+186,end+12),desc,bw-48,23,INK,False,3)
 elif kind=='table':
  headers,*rows=data;n=len(headers)
  fractions=[.34,.66] if n==2 else ([.29,.35,.36] if n==3 else [.25,.22,.24,.29])
  x=[50]
  for f in fractions:x.append(x[-1]+1180*f)
  rh=(y1-y0)/(len(rows)+1)
  box(d,(50,y0,1230,y1))
  for j,row in enumerate([headers]+rows):
   y=y0+j*rh
   if j==0:d.rectangle((54,y+3,1226,y+rh-3),fill='#204034')
   elif j%2==0:d.rectangle((54,y,1226,y+rh),fill='#182734')
   if j>0:d.line((65,y,1215,y),fill=LINE,width=1)
   for k,cell in enumerate(row):
    width=x[k+1]-x[k]-25
    sz=min(26,max(18,int(rh/2.5)))
    color=GREEN if j==0 else (INK if k==0 else MUTED)
    multiline(d,x[k]+14,y+max(6,(rh-sz*1.65)/2),cell,width,sz,color,j==0 or k==0,2,1.15)
 elif kind=='formula':
  a,b,c=data
  box(d,(50,y0,1230,y1))
  centered(d,640,y0+45,a,1090,36,MUTED,False,2)
  centered(d,640,y0+117,b,1090,49,GREEN,True,2)
  centered(d,640,y1-77,c,1090,24,INK,False,2)
 elif kind=='bars':
  unit,items=data; box(d,(50,y0,1230,y1))
  draw_text(d,76,y0+22,unit,25,MUTED,True)
  scale=max(abs(row[1]) for row in items); minval=min(0,min(r[1] for r in items))
  labelW=340
  graph_w=650;zero=430 if minval==0 else 430+graph_w*abs(minval)/(scale+abs(minval))
  scale_px=graph_w/(scale+abs(minval))
  rowh=(y1-y0-78)/len(items)
  d.line((zero,y0+62,zero,y1-13),fill=LINE,width=3)
  for i,(label,v,value) in enumerate(items):
   cy=y0+67+i*rowh+rowh/2
   sz=fitted(d,label,labelW,25,18,True);draw_text(d,76,cy-sz/2,label,sz,INK,True)
   xx=zero+v*scale_px; color=GREEN if v>=0 else AMBER
   if abs(xx-zero)>=2:box(d,(min(zero,xx),cy-15,max(zero,xx),cy+15),fill=color,r=5)
   # right side value column does not overlap bars
   draw_text(d,1100,cy-14,value,fitted(d,value,118,25,18,True),color,True)
 elif kind=='timeline':
  n=len(data); box(d,(50,y0,1230,y1)); step=1100/n
  xs=[90+step*(i+.5) for i in range(n)]; ym=398
  d.line((xs[0],ym,xs[-1],ym),fill=BLUE,width=5)
  for i,(label,desc) in enumerate(data):
   x=xs[i];d.ellipse((x-13,ym-13,x+13,ym+13),fill=GREEN)
   centered(d,x,ym-94,label,step-12,26,INK,True,2)
   centered(d,x,ym+42,desc,step-17,23,MUTED,False,4)
 elif kind=='ownership':
  a,b,c=data;box(d,(50,y0,1230,y1))
  for row in range(4):
   for col in range(7):
    x=90+col*87;y=311+row*64
    box(d,(x,y,x+71,y+49),fill=GREEN if col==3 and row==1 else '#2b4358',r=8)
  draw_text(d,745,322,a,32,GREEN,True)
  multiline(d,745,379,b,440,29,INK,True,2)
  multiline(d,745,465,c,440,27,MUTED,False,3)
 elif kind=='line':
  caption,values,labels=data;box(d,(50,y0,1230,y1));draw_text(d,76,y0+20,caption,25,MUTED,True)
  left,right,top,bottom=135,1155,335,540;mn=min(values);mx=max(values);rng=max(mx-mn,1)
  pts=[(left+i*(right-left)/(len(values)-1),bottom-(v-mn)*(bottom-top)/rng) for i,v in enumerate(values)]
  for y in [top,(top+bottom)//2,bottom]:d.line((left,y,right,y),fill=LINE,width=2)
  d.line(pts,fill=GREEN,width=5)
  for i,(x,y) in enumerate(pts):
   d.ellipse((x-6,y-6,x+6,y+6),fill=GREEN)
   centered(d,x,max(306,y-37),f'${values[i]}',125,23,INK,True)
   centered(d,x,557,labels[i],170,19,MUTED,False)
 elif kind=='candle':
  box(d,(50,y0,1230,y1));x=405; hi,lo=310,557;op=495;cl=371
  d.line((x,hi,x,lo),fill=GREEN,width=7);d.rectangle((x-75,cl,x+75,op),fill=GREEN)
  for yy,lab in [(hi,'High $23'),(cl,'Close $22'),(op,'Open $20'),(lo,'Low $19')]:
   d.line((x+75,yy,570,yy),fill=LINE,width=2);draw_text(d,584,yy-15,lab,23,INK,True)
  for i,s in enumerate(data):multiline(d,835,307+i*66,s,360,24,GREEN if i==0 else MUTED,i==0,2)
 elif kind=='rsi':
  box(d,(50,y0,1230,y1));left,right,y=125,1155,420
  d.rectangle((left,y-28,left+0.3*(right-left),y+28),fill='#263950')
  d.rectangle((left+0.3*(right-left),y-28,left+0.7*(right-left),y+28),fill='#26443b')
  d.rectangle((left+0.7*(right-left),y-28,right,y+28),fill='#50392c')
  for v,lab in zip([0,30,60,70,100],data):
   x=left+(right-left)*v/100
   if v==60:
    d.polygon([(x,y-40),(x-13,y-65),(x+13,y-65)],fill=GREEN);centered(d,x,y-106,lab,150,24,GREEN,True,2)
   else:
    d.line((x,y+28,x,y+45),fill=MUTED,width=2);centered(d,x,y+58,lab,210 if v in (30,70) else 100,20,INK,True,3)
  centered(d,640,565,'Momentum reference levels, not buy or sell instructions',1120,23,MUTED,False)
 elif kind in ('lecture','steps','question','answer'):
  box(d,(50,y0,1230,y1))
  if kind=='question':
   centered(d,640,y0+70,data[0],1060,40,INK,True,4)
   centered(d,640,y1-65,'Pause the lesson and answer before the explanation.',1060,24,GREEN,False,2)
  elif kind=='answer':
   end=multiline(d,88,y0+39,data[0],1100,37,GREEN,True,2)
   multiline(d,88,max(y0+126,end+20),data[1],1090,30,INK,False,3)
  elif kind=='steps':
   h=(y1-y0-35)/len(data)
   for i,step in enumerate(data):
    y=y0+18+i*h
    box(d,(79,y+10,128,y+59),fill='#204034',r=10)
    centered(d,103.5,y+20,str(i+1),40,23,GREEN,True)
    multiline(d,152,y+8,step,1040,28,INK,False,2,1.15)
    if i+1<len(data):d.line((78,y+h,1201,y+h),fill=LINE,width=1)
  else:
   h=(y1-y0-45)/len(data)
   for i,p in enumerate(data):
    y=y0+23+i*h
    d.rectangle((78,y+4,85,y+h-15),fill=GREEN if i==0 else BLUE)
    multiline(d,105,y+10,p,1085,31,INK if i==0 else MUTED,i==0,3 if len(data)>1 else 5,1.25)
 elif kind=='ma':
  box(d,(50,y0,1230,y1));x0,x1,y2,y3=120,1160,317,526
  series=[([10,12,11,13,14,12,13,11,13,14,12,14],GREEN),([10.4,11.0,11.2,11.7,12.5,13,13,12.3,12.3,13,13,13.3],BLUE),([10.2,10.6,10.9,11.3,11.7,12.1,12.4,12.4,12.5,12.6,12.8,12.9],AMBER)]
  for y in [y2,(y2+y3)//2,y3]:d.line((x0,y,x1,y),fill=LINE,width=2)
  for (values,col),label in zip(series,data):
   pts=[(x0+i*(x1-x0)/(len(values)-1),y3-(v-9)*((y3-y2)/6)) for i,v in enumerate(values)]
   d.line(pts,fill=col,width=5)
  for i,(label,(_,col)) in enumerate(zip(data,series)):
   x=125+340*i;d.line((x,563,x+45,563),fill=col,width=5);draw_text(d,x+59,549,label,23,INK,True)
 else:raise ValueError(kind)
 d.line((50,630,1230,630),fill=LINE,width=2)
 draw_text(d,50,649,'Educational illustration • Not a stock recommendation',20,MUTED)
 box(d,(1008,653,1230,662),fill='#38495b',r=4)
 box(d,(1008,653,1008+222*(scene+1)/len(lesson['visuals']),662),fill=GREEN,r=4)
 return im

def run(cmd):return subprocess.run(cmd,check=True,stdout=subprocess.PIPE,stderr=subprocess.PIPE,text=True).stdout
def stamp(sec):
 ms=round(sec*1000);h,ms=divmod(ms,3600000);m,ms=divmod(ms,60000);s,ms=divmod(ms,1000)
 return f'{h:02}:{m:02}:{s:02},{ms:03}'
def qpath(path):return "'"+str(path).replace("'","'\\''")+"'"
def wav_info(path,seconds):
 with wave.open(str(path),'rb') as w:
  if w.getsampwidth()!=2:raise ValueError('Expected PCM16 '+str(path))
  sr,ch,n=w.getframerate(),w.getnchannels(),w.getnframes()
  pcm=np.frombuffer(w.readframes(n),dtype='<i2').astype(np.float32)/32768
  rms=float(np.sqrt(np.mean(pcm**2))); peak=float(np.max(np.abs(pcm)))
  duration=n/sr
  if abs(duration-seconds)>.12 or rms<.003 or peak>=1:raise ValueError(f'Invalid audio {duration}, {peak}, {rms}')
  frame=sr*ch//2
  half=np.array([np.sqrt(np.mean(pcm[i:i+frame]**2)) for i in range(0,len(pcm),frame)])
  active=np.flatnonzero(half>10**(-48/20))
  if not len(active) or (active[-1]+1)*.5<duration*.70:raise ValueError(f'Unexpected early silence {duration}')
  return {'duration':duration,'rmsDb':round(20*math.log10(rms),1),'peakDb':round(20*math.log10(peak),1),'lastActiveApproximately':min(duration,round((active[-1]+1)*.5,1))}
def captions(rows):
 # These are script-based timing cues, not a speech-recognition transcript.
 result=[];i=0
 for start,end,text in rows:
  words=text.split()
  chunks=[words[j:j+9] for j in range(0,len(words),9)]
  n=len(words);k=0
  for ch in chunks:
   a=start+(end-start)*k/n;k+=len(ch);b=start+(end-start)*k/n
   i+=1;result+= [str(i),f'{stamp(a)} --> {stamp(b)}',' '.join(ch),'']
 return '\n'.join(result)
def render_lesson(l,manifest_dir,out,images_only=False):
 slug=l['slug']; num=l['number']; base=f'{num:02d}_{slug}'
 with tempfile.TemporaryDirectory(prefix='academy-') as tmp:
  td=Path(tmp); imgs=[]
  for scene in range(len(l['visuals'])):
   p=td/f'scene{scene+1}.png';template(l,scene).save(p);imgs.append(p)
  cover=out/(base+'.png');template(l,0).save(cover)
  if images_only:return {'slug':slug,'cover':cover.name}
  offset=0.;audio=[]; starts=[];script_rows=[];measurements=[];scene_index=0
  for i in range(1,9):
   m=json.loads((manifest_dir/f'{slug}-{i}.json').read_text())
   assert m['slug']==slug and m['part']==i
   count=len(m['transcript']); assert [r['text'] for r in m['transcript']]==l['video'][scene_index:scene_index+count]
   scene_index+=count
   path=Path(m['path']); info=wav_info(path,m['seconds']);measurements.append(info);audio.append(path)
   starts.extend([offset]+[offset+r['start']-.25 for r in m['transcript'][1:]])
   script_rows.extend([(offset+r['start'],offset+r['end'],r['text']) for r in m['transcript']])
   offset+=info['duration']
  assert scene_index==len(l['visuals'])==len(l['video'])
  starts.append(offset)
  with (td/'frames.txt').open('w') as f:
   for i,p in enumerate(imgs): f.write(f'file {qpath(p)}\nduration {starts[i+1]-starts[i]:.4f}\n')
   f.write(f'file {qpath(imgs[-1])}\n')
  (td/'audio.txt').write_text('\n'.join('file '+qpath(p) for p in audio)+'\n')
  srt=out/(base+'.srt');srt.write_text(captions(script_rows),encoding='utf-8')
  video=out/(base+'.mp4')
  cmd=['ffmpeg','-hide_banner','-loglevel','error','-y','-f','concat','-safe','0','-i',str(td/'frames.txt'),'-f','concat','-safe','0','-i',str(td/'audio.txt'),'-i',str(srt),
       '-map','0:v:0','-map','1:a:0','-map','2:s:0','-t',f'{offset:.3f}','-r','6','-c:v','libx264','-preset','ultrafast','-crf','21','-pix_fmt','yuv420p','-threads','2',
       '-af','loudnorm=I=-18:TP=-1.5:LRA=11','-ar','48000','-c:a','aac','-b:a','144k','-c:s','mov_text','-metadata:s:s:0','language=eng','-movflags','+faststart',str(video)]
  run(cmd)
  probe=json.loads(run(['ffprobe','-v','error','-show_streams','-show_format','-of','json',str(video)]))
  vs=next(s for s in probe['streams'] if s['codec_type']=='video')
  aud=next(s for s in probe['streams'] if s['codec_type']=='audio')
  assert vs['width']==1280 and vs['height']==720 and vs['codec_name']=='h264' and aud['codec_name']=='aac'
  assert any(s['codec_type']=='subtitle' for s in probe['streams'])
  duration=float(probe['format']['duration'])
  assert abs(duration-offset)<.55,(slug,duration,offset)
  run(['ffmpeg','-v','error','-i',str(video),'-map','0:v:0','-map','0:a:0','-f','null','-'])
  result={'number':num,'slug':slug,'title':l['title'],'video':video.name,'captions':srt.name,'cover':cover.name,'durationSeconds':round(duration,2),'sizeBytes':video.stat().st_size,'narrationSegments':measurements,'captionTiming':'script-based, reviewer should confirm speech/caption alignment','sceneStarts':[round(x,2) for x in starts[:-1]]}
  (out/(base+'.json')).write_text(json.dumps(result,indent=2),encoding='utf-8')
  print(f'{num:02} {slug}: {duration:.1f}s, {video.stat().st_size:,} bytes, decode PASS',flush=True);return result

def main():
 a=argparse.ArgumentParser();a.add_argument('catalog',type=Path);a.add_argument('manifest',type=Path);a.add_argument('out',type=Path);a.add_argument('--workers',type=int,default=3);a.add_argument('--images-only',action='store_true');a.add_argument('--only');a.add_argument('--wait-for-narration',action='store_true');args=a.parse_args()
 catalog=json.loads(args.catalog.read_text());args.out.mkdir(parents=True,exist_ok=True)
 lessons=[l for l in catalog['lessons'] if not args.only or args.only==l['slug']]
 def work(l):
  if args.wait_for_narration:
   import time
   while not all((args.manifest/f'{l["slug"]}-{i}.json').exists() for i in range(1,9)):
    time.sleep(5)
  return render_lesson(l,args.manifest,args.out,args.images_only)
 with ThreadPoolExecutor(max_workers=args.workers) as pool:
  results=list(pool.map(work,lessons))
 if not args.images_only:(args.out/'video-manifest.json').write_text(json.dumps(results,indent=2),encoding='utf-8')
 print(f'Finished {len(results)} lessons.')
if __name__=='__main__':main()
