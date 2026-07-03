# E-Card Duel

Jeu web complet en HTML/CSS/JS + Node.js/Socket.IO.

## Fonctions

- Règles de base : Empereur bat Citoyen, Citoyen bat Esclave, Esclave bat Empereur.
- Une manche = une main complète de 5 cartes maximum, jusqu'à duel décisif.
- Le premier joueur à 12 manches gagnées remporte la partie.
- Rôles par blocs de 3 manches : J1 Empereur pendant 3 manches, puis J2 Empereur pendant 3 manches, et ça alterne.
- Mode IA avec difficulté réglable.
- Mode local sur le même écran.
- Mode salon en ligne avec code à partager.
- Interface sombre façon anime/casino, table 3D, cartes inclinées, flips et effets.
- Onglet musique : choisir une musique locale, volume, lecture/pause, boucle.

## Installation

```bash
npm install
npm start
```

Puis ouvre :

```text
http://localhost:3000
```

Pour jouer à distance :

1. Lance le serveur sur ton PC.
2. Héberge le projet sur Render/Railway/Fly.io ou ouvre ton port avec un tunnel type ngrok.
3. Ton pote ouvre le même lien.
4. Crée un salon et donne-lui le code.

## Personnaliser les images

Le code n'inclut pas d'image Kaiji officielle. Mets tes propres assets dans :

```text
public/assets/
```

Tu peux remplacer ou ajouter :

- `background.jpg` : fond derrière la table.
- `avatar-j1.png` : avatar joueur 1.
- `avatar-j2.png` : avatar joueur 2.
- `emperor.png`, `citizen.png`, `slave.png`, `back.png` : visuels de cartes.

Si ces fichiers existent, le jeu les utilise automatiquement. Sinon il affiche des cartes générées en CSS.

## Déploiement GitHub Pages ?

GitHub Pages ne suffit pas pour le mode salon en ligne car il faut un serveur Socket.IO. Tu peux mettre la version solo/local sur GitHub Pages, mais pour les salons à code il faut Node.js sur Render/Railway/Fly.io.
