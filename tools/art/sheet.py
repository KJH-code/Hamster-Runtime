"""대조판: python sheet.py 결과.png 폭px 배율 배경색 이름앞부분...  (모자는 hat+ 로 햄스터 위에 겹친다)"""
import sys,os,json,glob
from PIL import Image,ImageDraw
D=os.environ.get('ART_OUT','/tmp/claude-0/s/624459800715/scratchpad/art')+'/sprites/'
out,W,s,bg=sys.argv[1],int(sys.argv[2]),float(sys.argv[3]),sys.argv[4];T=[]
for p in sys.argv[5:]:
    under=None
    if '+' in p:under,p=p.split('+')
    T+=[(under,f) for f in sorted(glob.glob(D+p.replace('/','__')+'*.png'))]
x=y=h=0;im=Image.new('RGB',(W,6000),bg);d=ImageDraw.Draw(im)
for u,f in T:
    a=Image.open(f);n=os.path.basename(f)[:-4]
    if u:
        k='run0' if n.endswith('run') else 'idle';g=D+f'ham__{u}__{k}';b=Image.open(g+'.png');jb,ja=[json.load(open(q)) for q in (g+'.json',f[:-4]+'.json')];c=Image.new('RGBA',(260,300));c.alpha_composite(b,(130-jb['ox'],180-jb['oy']));c.alpha_composite(a,(130-ja['ox'],180-ja['oy']));a=c.crop(c.getbbox())
    a=a.convert('RGBa').resize((max(1,round(a.width*s)),max(1,round(a.height*s))),Image.BOX if s<1 else Image.LANCZOS).convert('RGBA')
    if x+a.width>W:x=0;y+=h+16;h=0
    im.paste(a,(x,y),a)
    if s>=.7:d.text((x,y+a.height+1),n.split('__',1)[-1],fill='#ccc')
    x+=a.width+8;h=max(h,a.height)
im.crop((0,0,W,y+h+16)).save(out)
