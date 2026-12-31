# makes the light copies of the delivered photos; the PNG files themselves are only read
from PIL import Image
import json,os,sys
D=sys.argv[1]; os.makedirs(D+'/w',exist_ok=True); os.makedirs(D+'/share',exist_ok=True)
P=json.load(open(D+'/photos.json'))
for k,l in P.items():
    for m in l:
        src=Image.open(f"{D}/{m['f']}.png")
        if k=='hero':
            im=src.convert('RGB'); im.save(f"{D}/w/hero.webp",quality=80,method=6)
            w,h=im.size; cw=int(h*0.86); x=int((w-cw)*.52); im.crop((x,0,x+cw,h)).save(f"{D}/w/hero-m.webp",quality=78,method=6)
        else:
            im=src.convert('RGBA'); im.save(f"{D}/w/{m['f']}-800.webp",quality=86,method=6,alpha_quality=95)
            im.resize((480,480),Image.LANCZOS).save(f"{D}/w/{m['f']}-480.webp",quality=86,method=6,alpha_quality=95)
            bg=Image.new('RGB',(1200,630),(238,241,246)); px=bg.load()
            for y in range(630):
                t=abs(y-250)/380; c=tuple(int(a+(b-a)*min(1,t)) for a,b in zip((250,251,253),(222,227,235)))
                for x in range(1200): px[x,y]=c
            c=im.resize((1120,1120),Image.LANCZOS); bg.paste(c,(40,-262),c); bg.save(f"{D}/share/{m['f']}.jpg",quality=84,optimize=True,progressive=True)
        m['o']=1
json.dump(P,open(D+'/photos.json','w'),ensure_ascii=False,separators=(',',':'))
l=Image.open(D+'/../img/logo.png').convert('RGBA'); l.save(D+'/../img/logo.webp',lossless=True,exact=True,method=6)
s=Image.open(f"{D}/hero.png").convert('RGB').resize((28,15),Image.LANCZOS); s.save('/tmp/v138/lq.webp',quality=50)
