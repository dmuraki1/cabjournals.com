# Store icon, Android adaptive icon layers and splash screens, drawn at full size from limits/logo.png (the CAB Limits
# logo, 720 px wide) so they stay sharp. Then: npx capacitor-assets generate
from PIL import Image
import os
here=os.path.dirname(os.path.abspath(__file__)); out=os.path.join(here,"..","assets")
GREEN=(47,58,43); INK=(23,28,21)  # theme_color and background_color in limits/manifest.webmanifest
logo=Image.open(os.path.join(here,"..","..","limits","logo.png")).convert("RGBA")
mark=logo.crop((0,0,720,492))  # CAB LIMITS without the CAST & BLAST line, which is unreadable at icon size
def place(canvas,img,w):
    h=round(img.height*w/img.width); im=img.resize((w,h),Image.LANCZOS)
    canvas.alpha_composite(im,((canvas.width-w)//2,(canvas.height-h)//2)); return canvas
icon=place(Image.new("RGBA",(1024,1024),GREEN+(255,)),mark,700); icon.convert("RGB").save(f"{out}/icon-only.png")
place(Image.new("RGBA",(1024,1024),(0,0,0,0)),mark,540).save(f"{out}/icon-foreground.png")  # inside the adaptive-icon safe circle
Image.new("RGB",(1024,1024),GREEN).save(f"{out}/icon-background.png")
for name in ("splash","splash-dark"):
    place(Image.new("RGBA",(2732,2732),INK+(255,)),logo,720).convert("RGB").save(f"{out}/{name}.png")
print("icons drawn")
# Google Play feature graphic, 1024 x 500: the full logo on marsh green.
fg=place(Image.new("RGBA",(1024,500),GREEN+(255,)),logo,560); fg.convert("RGB").save(f"{out}/play-feature-graphic.png")
