"""렌더링한 그림을 시트로 묶어 public/art 에 쓴다: python tools/art/pack.py [품질]"""
import os,sys,json,glob
from PIL import Image,ImageEnhance
HERE=os.path.dirname(os.path.abspath(__file__));D=os.environ.get('ART_OUT','/tmp/claude-0/s/624459800715/scratchpad/art');OUT=HERE+'/../../public/art';Q=int(sys.argv[1]) if len(sys.argv)>1 else 92;SZ=2048;os.makedirs(OUT,exist_ok=True)
for f in glob.glob(OUT+'/*'):os.remove(f)
G={}
def tone(g,a):
    """펠트는 털 사이 그늘 때문에 나무보다 쨍해 보여서 채도를 조금 뺀다"""
    return ImageEnhance.Color(a).enhance(.80) if g=='skin-felt' else a
for f in sorted(glob.glob(D+'/sprites/*.png')):
    n=os.path.basename(f)[:-4].replace('__','/');p=n.split('/');g=f'skin-{p[1]}' if p[0]=='block' else 'ham' if p[0]=='ham' else 'dress' if p[0]=='dress' else 'big' if p[0] in('big','title') else 'main';G.setdefault(g,[]).append((n,tone(g,Image.open(f).convert('RGBA')),json.load(open(f[:-4]+'.json'))))
def pack(items):
    """스카이라인: 큰 것부터 가장 낮은 자리에. 그림 사이 2px. 2048 에 못 들어가면 다음 장"""
    sheets=[];rest=sorted(items,key=lambda t:(-max(t[1].size),-t[1].height,-t[1].width,t[0]))
    while rest:
        sky=[0]*(SZ+2);put=[];left=[]
        for it in rest:
            w,h=it[1].size;assert w<=SZ and h<=SZ,it[0];best=None;x=0
            while x+w<=SZ:
                y=max(sky[x:x+w])
                if y+h<=SZ and (best is None or y<best[0]):best=(y,x)
                x+=4
            if best is None:left.append(it);continue
            y,x=best;put.append((it,x,y))
            for i in range(max(0,x-2),min(SZ,x+w+2)):sky[i]=y+h+2
        sheets.append(put);rest=left
    return sheets
names=[];sprites={}
for g in sorted(G):
    S=pack(G[g])
    for i,put in enumerate(S):
        W=max(x+it[1].width for it,x,_ in put);H=max(y+it[1].height for it,_,y in put);im=Image.new('RGBA',(W,H));f=g+('' if len(S)==1 else f'-{i}')+'.webp'
        for (n,a,j),x,y in put:im.paste(a,(x,y));sprites[n]=[len(names),x,y,*a.size,j['ox'],j['oy']]
        im.save(f'{OUT}/{f}',quality=Q,method=6,alpha_quality=90);names.append(f);print(f,W,H,len(put),os.path.getsize(f'{OUT}/{f}')//1024,'KB')
al=json.load(open(D+'/alias.json'))
for a,b in al.items():
    if b in sprites:sprites[a]=sprites[b]
json.dump({'sheets':names,'sprites':dict(sorted(sprites.items()))},open(OUT+'/atlas.json','w'),separators=(',',':'))
for r in ('den','night','garden','kitchen'):
    if os.path.exists(f'{D}/room-{r}.png'):Image.open(f'{D}/room-{r}.png').save(f'{OUT}/room-{r}.webp',quality=80,method=6);print('room',r,os.path.getsize(f'{OUT}/room-{r}.webp')//1024,'KB')
print('합계',round(sum(os.path.getsize(f) for f in glob.glob(OUT+'/*'))/1e6,2),'MB')
