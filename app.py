import sys
from pathlib import Path

from engine import app
from studio import register_studio

register_studio(app)  # Vercel importe ce fichier : là-bas, le studio reste coupé

if __name__ == "__main__":
    # Lancé à la main (python app.py) = sur ton ordinateur : studio toujours actif.
    register_studio(app, force=True)
    port = int(sys.argv[1]) if len(sys.argv) > 1 else 5000   # python app.py 5001
    print(f"\n  loom · dossier : {Path(__file__).resolve().parent}"
          f"\n  Studio : http://127.0.0.1:{port}/studio/"
          f"\n  Démo   : http://127.0.0.1:{port}/demo/\n")
    app.run(debug=True, port=port)
