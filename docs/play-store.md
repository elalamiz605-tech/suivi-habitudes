# Momentum sur Google Play : ce qu'il faut

## 1. Emballer la PWA (PWABuilder, gratuit)
1. Aller sur https://www.pwabuilder.com, entrer `https://elalamiz605-tech.github.io/suivi-habitudes/app.html`, cliquer **Package for stores → Android**.
2. Options : Package ID `tech.elalamiz605.momentum`, App name `Momentum`, Launcher name `Momentum`, Display `standalone`, Status bar et Nav bar `#090a0c`, Signing key `Create new` (garder le fichier `.keystore` et ses mots de passe en lieu sûr : ils servent à toutes les mises à jour).
3. Télécharger le zip : il contient `app-release-bundle.aab` (à envoyer sur Play) et `assetlinks.json`.
4. Copier `assetlinks.json` dans le dossier `.well-known/` du dépôt `suivi-habitudes` (créer le dossier), commit, push. Sans ce fichier, l'app s'ouvre avec une barre de navigateur.

## 2. Compte développeur Google Play
- https://play.google.com/console : 25 $ une fois, pièce d'identité, quelques jours de vérification.
- Un nouveau compte personnel doit faire tester l'app par au moins 12 testeurs pendant 14 jours (test fermé) avant de demander l'accès à la production. Les amis testeurs servent à ça : leurs e-mails Google dans la liste de testeurs.

## 3. Fiche Play Store (texte prêt)

**Nom** : Momentum – Habitudes & tâches

**Description courte** (80 car.) : Habitudes, tâches et routines. Sans rater deux fois. Vos données restent à vous.

**Description longue** :
Momentum vous aide à tenir vos habitudes et à organiser vos tâches, sans jamais rater deux fois de suite.

• Habitudes : à cocher, numériques (8 verres d'eau) ou à arrêter. Cinq fréquences, rappels, minuteur, note et humeur du jour.
• Jamais deux fois : après un raté, une version mini pour reprendre dès le lendemain. Chaque validation est un vote pour qui vous devenez.
• Routines : enchaînez vos habitudes du matin ou du soir, étape par étape.
• Programmes prêts à l'emploi : démarrage en douceur, 30 jours sans sucre, routine Ramadan, préparation examens, remise en forme 8 semaines, détox numérique…
• Tâches : tableau Kanban, priorités, échéances, projets, sous-tâches.
• Statistiques, séries, badges, et votre année en 3D à partager.
• Bilan du dimanche : ce qui a marché, ce qui a bloqué, une chose à changer en un clic.
• Compte optionnel : synchronisation entre appareils chiffrée de bout en bout, rappels même app fermée, défi entre amis, double authentification.
• Hors ligne, en 4 langues (français, English, español, العربية), thème sombre ou clair.

Sans compte, rien ne quitte votre téléphone. Pas de pub, pas de traceurs.

**Catégorie** : Productivité. **Classification** : Tout public.
**Politique de confidentialité** : https://elalamiz605-tech.github.io/suivi-habitudes/privacy.html
**E-mail de contact** : elalamiz605@gmail.com

**Captures d'écran** : 4 à 8 captures de téléphone (1080×1920 ou proches), par exemple Aujourd'hui, Habitudes, Mon année, Bilan, Programmes, Routine en cours. Icône 512×512 : `assets/icons/icon-512.png`. Image de présentation 1024×500 à créer.

**Sécurité des données (formulaire Play)** : collecte e-mail (compte, optionnel), données chiffrées en transit, suppression possible par l'utilisateur, pas de partage avec des tiers, pas de publicité.

## 4. Mises à jour
Chaque mise à jour du site est automatique dans l'app Android (c'est le site qui est affiché). Le fichier `.aab` ne se renvoie que si l'icône, le nom ou les permissions changent.
