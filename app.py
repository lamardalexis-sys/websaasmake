import os

from engine import app
from studio import register_studio

register_studio(app)

if __name__ == "__main__":
    if "studio" in app.blueprints:
        print("\n  Studio : http://127.0.0.1:5000/studio/\n  Démo   : http://127.0.0.1:5000/demo/\n")
    else:
        why = "VERCEL est défini" if os.environ.get("VERCEL") else "LOOM_STUDIO=0"
        print(f"\n  Studio désactivé ({why}).\n")
    app.run(debug=True, port=5000)
