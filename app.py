"""Point d'entrée : le moteur (les applis clients) et, en local, le studio.

    python app.py            → http://127.0.0.1:5000        les applis
                               http://127.0.0.1:5000/studio le studio
Sur Vercel, ce fichier est trouvé tout seul ; le studio n'y est pas actif.
"""
from engine import app
from studio import register_studio

register_studio(app)

if __name__ == "__main__":
    app.run(debug=True, port=5000)
