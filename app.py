from pathlib import Path

from engine import app
from studio import register_studio

register_studio(app)  # Vercel importe ce fichier : là-bas, le studio reste coupé

if __name__ == "__main__":
    # Lancé à la main (python app.py) = sur ton ordinateur : studio toujours actif.
    register_studio(app, force=True)
    print(f"\n  loom · dossier : {Path(__file__).resolve().parent}"
          "\n  Studio : http://127.0.0.1:5000/studio/"
          "\n  Démo   : http://127.0.0.1:5000/demo/\n")
    app.run(debug=True, port=5000)
