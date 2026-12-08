---
title: "Code Mode - une nouvelle façon d'exposer votre MCP"
status: draft
---

> Brouillon non publié, destiné au Ghost LAB local. Les mesures proviennent du
> benchmark enregistré dans ce dépôt. Les tests de bout en bout avec Copilot
> Studio et les mesures de consommation réelle du modèle restent à réaliser.
> Ce fichier ne constitue pas une preuve de création du brouillon dans Ghost.

Dans [mon premier article sur Ghost et Copilot Studio](https://blog.lsonline.fr/2026/08/23/ghost-mcp-copilot-studio/),
j'expliquais comment connecter un serveur MCP HTTP à un agent pour gérer un blog.
L'agent disposait d'outils explicites : lire un article, créer une page,
rechercher un membre, modifier un tag...

Cette approche fonctionne. Mais quand le catalogue s'étoffe, une question
apparaît : combien de contexte le modèle consomme-t-il pour comprendre les
outils et parcourir leurs réponses, plutôt que pour accomplir la demande ?

J'ai donc ajouté un second mode à mon serveur Ghost MCP, toujours hébergé dans
Docker : **Code Mode**. L'interface passe de 48 outils à deux. Ce n'est ni une
nouvelle version du protocole MCP, ni une migration obligatoire vers Cloudflare.

## Du MCP classique à Code Mode : d'où vient l'idée ?

MCP a été lancé par Anthropic en novembre 2024 pour standardiser la connexion
entre les agents et leurs outils ou sources de données.

Dans une intégration classique, le modèle choisit un outil, produit ses
arguments, reçoit sa réponse, puis décide de l'étape suivante. Une opération
composée peut donc demander plusieurs allers-retours avec le modèle.
Les catalogues volumineux et les réponses intermédiaires peuvent alourdir son
contexte. Ce coût dépend toutefois du client : découverte à la demande et cache
peuvent déjà limiter ce problème.

Cloudflare a présenté l'approche sous le nom
[Code Mode](https://blog.cloudflare.com/code-mode/) : laisser le modèle écrire
du code pour composer les appels et traiter leurs résultats. Anthropic a
également documenté
[l'exécution de code avec MCP](https://www.anthropic.com/engineering/code-execution-with-mcp).
Les primitives existaient déjà ; l'intérêt est leur application à
l'orchestration d'outils.

Au lieu de demander au modèle de transporter et d'analyser chaque réponse
complète, une partie du travail s'exécute dans un environnement contrôlé.
Seul le résultat utile revient dans la conversation.

**MCP reste le protocole de connexion. Code Mode change la manière d'exposer et
de composer les capacités.**

## Pourquoi cette approche attire-t-elle l'attention ?

Les agents se connectent à davantage de services et exécutent des tâches plus
longues. Dans ce contexte, trois mécanismes sont intéressants :

- **Découvrir progressivement** : charger les schémas nécessaires à la demande,
  plutôt que tout le catalogue.
- **Composer des opérations** : pagination, conditions et transformations
  peuvent se dérouler sans une nouvelle décision du modèle à chaque étape.
- **Réduire les résultats intermédiaires** : retourner cinq titres ou un
  compteur au lieu de plusieurs articles complets.

Cela peut réduire le contexte et certains allers-retours. Cela ne garantit
pas une baisse de facture, une meilleure fiabilité ou une réponse plus rapide :
la découverte, le code généré, l'exécution et les erreurs ont aussi un coût.
Les gains publiés par d'autres équipes ne sont pas mes propres résultats.

## Mon cas concret : un blog Ghost dans Docker

Mon implémentation expose deux outils MCP :

| Outil | Rôle |
| --- | --- |
| `ghost_search` | Rechercher les opérations et obtenir leurs schémas d'entrée |
| `ghost_execute` | Exécuter un corps de fonction JavaScript asynchrone limité aux opérations Ghost |

Ce sont deux **outils**, pas nécessairement deux URL HTTP.

Pour lister cinq articles publiés, l'agent découvre d'abord `posts_browse` :

```json
{"query":"posts_browse","limit":1}
```

Il transmet ensuite ce corps de fonction dans le champ `code` de
`ghost_execute` :

```javascript
const posts = await ghost.call("posts_browse", {
  filter: "status:published",
  limit: 5,
  page: 1,
  order: "published_at DESC"
});
return posts.map(post => ({
  id: post.id,
  title: post.title,
  url: post.url
}));
```

Les réponses complètes restent dans l'environnement d'exécution ; le modèle ne
reçoit que la projection retournée. Ghost fournit toujours les données
initiales : une projection ne réduit pas à elle seule le volume reçu du backend.

Les mêmes gestionnaires servent aux opérations sur les articles, pages, tags,
membres et autres ressources exposées. Code Mode n'ajoute pas les ressources
absentes du SDK et ne contourne pas les permissions.

### Le choix du mode reste explicite

L'image construite avec cette implémentation accepte :

```text
MCP_TOOL_MODE=classic
MCP_TOOL_MODE=codemode
```

`classic` désigne le mode historique ; `legacy` n'est pas une valeur valide.
Sans variable, le serveur reste en mode classique. Le fichier Compose local
choisit Code Mode par défaut. Après un changement, il faut actualiser la
connexion du client pour éviter un catalogue d'outils périmé.

Ce travail est préparé sur la branche `feature/codemode`. Il ne faut pas
supposer qu'une image de release déjà publiée contient ces changements.
Aucun service Cloudflare n'est nécessaire.

## Le benchmark local : ce que les chiffres disent vraiment

J'ai séparé deux niveaux :

1. Des tests synthétiques avec réponses Ghost simulées et transports MCP réels,
   pour comparer des scénarios reproductibles.
2. Des appels MCP HTTP vers un Ghost LAB jetable, via
   `http://0.0.0.0:3000/`, pour vérifier les opérations réelles.

Pour le second niveau, les résultats classiques ont été sauvegardés avant le
passage à Code Mode. La même image Docker et le même backend ont été utilisés.
Le mode classique testé est celui du build courant, pas une reconstruction
d'une ancienne image.

### Vue d'ensemble des appels HTTP

| Mesure enregistrée | Classique | Code Mode |
| --- | ---: | ---: |
| Outils exposés | 48 | 2 |
| Opérations invoquées | 48/48 | 48/48 |
| Scénarios réussis | 30/48 | 30/48 |
| Tokens de référence du catalogue initial | 12 595 | 449 |
| Tokens de référence de découverte supplémentaire | 0 | 14 629 |
| Tokens de référence des échanges sélectionnés | 31 887 | 11 715 |
| **Total catalogue + découverte + échanges sélectionnés** | **44 482** | **26 793** |
| Somme des médianes de 38 opérations hors suppression | 436,94 ms | 539,18 ms |

Le total de référence baisse de **39,8 %**, découverte comprise.
La somme des médianes affichées augmente de **23,4 %**.

Ces deux chiffres demandent des précautions :

- Les tokens sont calculés localement avec `cl100k_base` sur les payloads JSON.
  Ce ne sont **pas les tokens facturés par Copilot**.
- Le total compte un catalogue par mode, les cinq recherches Code Mode et un
  échange sélectionné par opération. Il ne cumule pas toutes les répétitions,
  les tentatives de diagnostic ou les retries.
- Les payloads de confirmation et le framing HTTP/SSE sont exclus. Les
  instructions du skill et le reste du contexte du modèle ne sont pas inclus.
- Les tokens des opérations non disponibles, bloquées ou en échec sont bien
  comptés. Un échec correspondant dans les deux modes n'est pas un succès.
- La somme des médianes n'est **pas une durée de session mesurée**. Elle exclut
  les suppressions avec approbation, la connexion et la découverte.
- Les lectures réussies ont généralement cinq échantillons ; les écritures et
  erreurs, un seul. Ce petit échantillon séquentiel ne démontre pas de différence
  statistiquement significative.

Pourquoi seulement 30 réussites ? Douze opérations rencontrent une ressource
absente du SDK, quatre sondes de suppression sont bloquées faute de cible de
test créée, une modification de profil est refusée par les permissions et la
suppression d'une newsletter échoue sur un endpoint introuvable.

Les résultats détaillés et les limites sont conservés dans
`tests-performances.md`. Les tests ont aussi laissé deux newsletters archivées
dont la suppression a échoué et deux images, faute d'outil de suppression
d'image. Le nettoyage ne doit donc pas être présenté comme intégral.

**Conclusion intermédiaire : les payloads présentés au modèle sont plus petits,
mais je n'ai pas démontré de gain de vitesse de bout en bout, de coût Copilot
réel ou de tokens générés par seconde.**

## Moins de complexité dans le MCP, davantage dans l'agent ?

Oui, pour la composition des tâches. Non, si cela signifie que le serveur
devient plus simple à sécuriser.

| Responsabilité | Où se trouve-t-elle dans cette implémentation ? |
| --- | --- |
| Choisir les opérations, écrire la logique et sélectionner les résultats | Agent |
| Décrire les opérations à la demande | MCP |
| Exécuter et limiter le JavaScript | Runtime isolé côté serveur |
| Valider les paramètres et appliquer les permissions Ghost | Gestionnaires serveur et Ghost |
| Faire confirmer les suppressions | Serveur MCP, client compatible et utilisateur |
| Distribuer les consignes métier et techniques | Skill ou instructions de l'agent |

L'interface visible est réduite, mais j'ajoute un runtime QuickJS WebAssembly,
un pont vers les opérations existantes et des limites d'exécution.
Il n'y a pas d'accès au filesystem, au processus Node ou à un réseau arbitraire.
Les identifiants restent dans le contexte de connexion.

Deux outils ne signifient donc ni deux permissions, ni une surface de risque
divisée par 24. `ghost_execute` peut toujours créer, modifier, publier et
supprimer selon les droits accordés.

Les écritures ne sont pas transactionnelles. Une erreur après une modification
n'annule pas cette modification. Le sandbox ne protège pas non plus contre
une mauvaise décision autorisée par les identifiants de l'agent.

## Ajouter Code Mode dans Copilot Studio

Le branchement HTTP et l'authentification restent ceux du
[premier article](https://blog.lsonline.fr/2026/08/23/ghost-mcp-copilot-studio/).
Voici ce qui change pour un agent utilisant le **Microsoft Copilot harness** :

1. Déployer un build compatible avec `MCP_TOOL_MODE=codemode`.
2. Fournir un endpoint HTTPS joignable depuis Copilot Studio. L'adresse locale
   utilisée pour mon benchmark n'est pas accessible depuis le cloud.
3. Dans **Build > Tools**, ajouter le serveur MCP ou actualiser la connexion
   existante. Vérifier la présence de `ghost_search` et `ghost_execute`.
4. Dans **Build > Skills > Add skill > Upload a skill**, importer `SKILL.md`
   depuis `.github/skills/ghost-codemode/` dans le dépôt.
5. Tester une lecture bornée dans **Preview**, puis inspecter l'activité :
   recherche du schéma, code soumis, résultat et éventuelles erreurs.
6. Valider les écritures sur des données jetables et vérifier séparément que
   le client présente réellement les confirmations de suppression.

Microsoft documente
[l'ajout d'un serveur MCP](https://learn.microsoft.com/microsoft-copilot-studio/agents-experience/tools-add-mcp-server)
et [l'import d'un skill](https://learn.microsoft.com/microsoft-copilot-studio/agents-experience/skills-add-existing).
Les interfaces et disponibilités dépendent du harness et du tenant ; ce guide
ne prouve pas une compatibilité universelle de Copilot Studio.

Le skill explique comment découvrir les schémas, appeler `ghost.call`, paginer,
limiter les résultats et respecter les garde-fous. Il ne recopie pas les
48 schémas et ne donne aucun droit supplémentaire.

**Pour mon déploiement, MCP et skill doivent être livrés ensemble**, ou le
mode d'emploi doit être intégré aux instructions d'un agent. Avec le mode
classique, chaque description d'opération était directement visible ; avec
Code Mode, elle reste disponible, mais l'agent doit d'abord savoir la chercher.
Le skill fournit ce parcours : découvrir, lire le schéma, composer, exécuter
et vérifier. L'utilisateur final ne devrait pas avoir à l'expliquer.

Il s'agit d'une exigence pratique de mon intégration, pas d'une obligation du
protocole MCP. Le skill favorise le bon usage sans le garantir : les permissions
et garde-fous restent imposés côté serveur. Mon image Docker et mon manifeste
MCP n'installent pas ce skill dans le client.

Cette configuration Studio reste à valider dans mon LAB : je ne présente pas
ces étapes comme un test de bout en bout déjà réussi.

## BYO MCP, agent spécialisé et A2A : trois sujets différents

Enregistrer un serveur via **BYO MCP dans Agent 365** fournit un chemin
d'approbation, de gouvernance et d'observabilité. Cela ne transforme pas le
serveur en agent et ne crée pas une expérience utilisateur.

La [documentation Microsoft sur BYO MCP](https://learn.microsoft.com/microsoft-agent-365/admin/manage-byo-mcp-server)
liste actuellement Copilot Studio, VS Code, Claude Code et GitHub Copilot CLI
parmi les clients pris en charge en preview. Elle indique que les agents
déclaratifs Microsoft 365 ne sont pas pris en charge par ce chemin à ce stade.
Il ne faut donc pas conclure qu'une inscription rend les outils disponibles
dans toutes les conversations générales de Microsoft 365 Copilot.

Un agent Ghost dédié est un choix utile : il porte les instructions, les
connexions et une expérience métier claire. Un agent généraliste correctement
configuré peut aussi utiliser ces outils.

- **MCP** connecte un agent à des capacités.
- **Un skill** guide son utilisation de ces capacités.
- **A2A** concerne une délégation entre agents ; ce n'est pas une dépendance
  de Code Mode.

Un utilisateur peut dialoguer directement avec un agent équipé du MCP, sans
agent intermédiaire. Il utilise alors une expérience d'agent, pas le serveur
MCP seul. Publier cette expérience dans Microsoft 365 est une étape distincte,
avec ses propres conditions de prise en charge.

Pour un CLI, OpenCode ou un autre client, il faut également une connexion MCP
et des consignes adaptées. Le chargement de `SKILL.md` dépend du support et des
emplacements reconnus par chaque client : copier le fichier n'est pas une
garantie universelle. Je n'ai pas validé ces parcours dans tous ces outils.

## Avantages et inconvénients

| Atouts possibles | Contreparties |
| --- | --- |
| Catalogue initial plus compact | Découverte supplémentaire à payer |
| Résultats intermédiaires filtrés avant le modèle | Génération de code et schémas consomment aussi du contexte |
| Composition de tâches dans une exécution | Davantage de logique à produire et déboguer pour l'agent |
| Réutilisation des opérations existantes | Runtime et isolation supplémentaires côté serveur |
| Instructions réutilisables dans un skill | Distribution et maintenance du skill par client |
| Potentiellement moins d'allers-retours avec le modèle | Aucun gain de latence garanti ; mes appels locaux sont plus lents |

Les petites opérations peuvent coûter davantage en payload avec Code Mode :
le code et la découverte peuvent dépasser une réponse classique déjà concise.
Le bénéfice dépend du volume et de la composition, pas simplement du verbe
« créer » ou « lire ».

Les limites sont concrètes : 32 appels par exécution, 16 000 caractères de
source, 100 ms de CPU JavaScript, 150 secondes de temps total, 64 Kio
d'arguments par opération et de résultat final, 1 Mio par réponse d'opération.
Une image encodée en base64 peut dépasser ces limites avant même la limite
d'upload Ghost. Le mode classique reste pertinent pour certains usages.

## Ce que je retiens

Code Mode ne remplace ni MCP, ni les permissions, ni un bon agent. Il déplace
une partie de l'orchestration vers du code et réduit potentiellement les
données inutiles dans le contexte du modèle.

Sur mon LAB, le total de payloads de référence sélectionnés baisse de 39,8 %,
découverte comprise. Ce résultat est intéressant, mais ne permet pas
d'annoncer « 39,8 % de facture Copilot en moins ».

La suite sera de mesurer les mêmes tâches dans Copilot Studio : réussite,
retries, temps de réponse de bout en bout, confirmations et télémétrie de
tokens réellement disponible. C'est cette étape qui dira si une interface
plus compacte devient un bénéfice concret pour l'utilisateur.
