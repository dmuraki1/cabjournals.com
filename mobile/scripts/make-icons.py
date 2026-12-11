# Draws the store icon, Android adaptive icon layers and splash screens at full size from the same design as
# hunt/icon-512.png (so they are sharp, not upscaled). Then: npx capacitor-assets generate
from PIL import Image, ImageDraw, ImageFont
import os, sys
out=os.path.join(os.path.dirname(__file__),"..","assets")
BG=(31,51,40); INK=(237,231,220); ORANGE=(224,138,92)
FONT="/usr/share/fonts/truetype/dejavu/DejaVuSerif-Bold.ttf"
def mark(img,cx,cy,w):
    # "CAB" over three bars, the last one orange. w = width of the whole mark.
    d=ImageDraw.Draw(img); s=w/360
    f=ImageFont.truetype(FONT,int(150*s)); t="CAB"; bb=d.textbbox((0,0),t,font=f)
    tw=bb[2]-bb[0]; d.text((cx-tw/2-bb[0],cy-170*s-bb[1]),t,font=f,fill=INK)
    x0=cx-w/2; r=16*s
    for i,(ln,c) in enumerate([(212,INK),(292,INK),(358,ORANGE)]):
        y=cy+40*s+i*56*s; d.rounded_rectangle([x0,y,x0+ln*s,y+32*s],radius=r,fill=c)
icon=Image.new("RGB",(1024,1024),BG); mark(icon,512,512,720); icon.save(f"{out}/icon-only.png")
fg=Image.new("RGBA",(1024,1024),(0,0,0,0)); mark(fg,512,512,470); fg.save(f"{out}/icon-foreground.png")  # inside the adaptive safe zone
Image.new("RGB",(1024,1024),BG).save(f"{out}/icon-background.png")
for name,bg in [("splash",(19,26,21)),("splash-dark",(19,26,21))]:
    sp=Image.new("RGB",(2732,2732),bg); mark(sp,1366,1366,700); sp.save(f"{out}/{name}.png")
print("icons drawn")
