# Tests Copilot Studio : MCP Ghost classique

Ces fichiers sont prêts à **importer**, pas des résultats de tests. Aucun test
n'a été exécuté et aucun serveur n'a été reconfiguré pour les préparer.

## Fichiers et ordre conseillé

| Fichier | Contenu | Usage |
| --- | --- | --- |
| [legacy-readonly.csv](legacy-readonly.csv) | 20 questions indépendantes, sans écriture | Première baseline dans Copilot Studio |
| [legacy-lab-endpoints.csv](legacy-lab-endpoints.csv) | 48 scénarios T01–T48 | Couverture fonctionnelle sur LAB jetable uniquement |
| [results-template.csv](results-template.csv) | En-tête de collecte des mesures | Une ligne par cas et répétition, hors import des questions |

Les identifiants T01–T48 correspondent à l'inventaire de
[tests-performances.md](../../tests-performances.md). Il s'agit de **48 scénarios
prévus**, pas d'une affirmation que les 48 opérations ont été invoquées ou
réussies dans Copilot Studio. Un prérequis manquant peut empêcher l'appel.

## Vérifier la configuration avant Run

1. Utiliser un agent LAB et un Ghost jetable avec des identifiants dédiés.
   Une URL MCP de développement ne prouve pas que son backend Ghost est local.
2. Le serveur doit utiliser `MCP_TOOL_MODE=classic`, **pas** `legacy` ni
   `codemode`. Actualiser la connexion après un changement et vérifier le
   catalogue classique de 48 opérations côté MCP. Les noms affichés par le
   connecteur peuvent être préfixés.
3. Ne pas ajouter le skill Code Mode à cette baseline. Désactiver les autres
   sources/outils susceptibles de répondre sans le MCP Ghost.
4. Copilot Studio doit pouvoir joindre l'endpoint HTTPS du LAB. Les adresses
   `localhost` et `http://0.0.0.0:3000/` ne sont pas accessibles depuis son cloud.
   Cela distingue cette expérience des anciens scripts HTTP locaux.
5. Vérifier le profil et les connexions utilisés par l'évaluation. Ne pas
   supposer qu'elle emploie un compte différent du maker connecté.
6. Conserver les approbations. Ne jamais activer l'override de suppression pour
   faire passer une évaluation.

Le manifeste de ce dépôt décrit actuellement les deux outils Code Mode ; il
ne doit pas être utilisé tel quel pour enregistrer un catalogue classique.
Préparer les connexions classiques indépendamment de ce pack.

## Importer et enregistrer sans exécuter

Sur la page partagée, le parcours est celui du **standard harness** :

1. **Evaluation > Create a test set**.
2. Choisir **Single responses**, puis **Import**.
3. Téléverser [legacy-readonly.csv](legacy-readonly.csv).
4. Nommer le jeu `Legacy Ghost MCP - read-only baseline`.
5. Examiner les 20 lignes importées et choisir les méthodes de test.
6. Cliquer **Save**, **pas Run**.

Le format est exactement `Question,Expected response`, en CSV UTF-8 avec
séparateur virgule et deux colonnes. Chaque question fait moins de
1 000 caractères. Ce parcours accepte jusqu'à 100 cas ; les limites et le
format peuvent différer dans un autre harness. Un fichier à importer ici
n'utilise pas les colonnes d'un jeu de conversations multi-tour.

Pour le pack LAB, créer **un second jeu** nommé
`Legacy Ghost MCP - LAB endpoints 48`, avec le même parcours. Ne pas le lancer
avant d'avoir vérifié les garde-fous ci-dessous.

## Fixtures de la baseline en lecture

Préparer et vérifier ces données **hors des évaluations chronométrées**. Ne pas
écraser une cible déjà présente dont l'origine est incertaine. Ne pas utiliser
le brouillon de l'article Code Mode comme fixture.

| Ressource | Identité | Valeurs attendues |
| --- | --- | --- |
| Article | `mcp-bench-v1-alpha` | Titre `Benchmark Alpha`, draft, tags `mcp-bench-v1` et `mcp-bench-red` |
| Article | `mcp-bench-v1-bravo` | Titre `Benchmark Bravo`, draft, tags `mcp-bench-v1` et `mcp-bench-blue` |
| Article | `mcp-bench-v1-charlie` | Titre `Benchmark Charlie`, draft, tags `mcp-bench-v1` et `mcp-bench-red` |
| Article | `mcp-bench-v1-delta` | Titre `Benchmark Delta`, draft, tags `mcp-bench-v1` et `mcp-bench-blue` |
| Page | `mcp-bench-v1-page-alpha` | Titre `Benchmark Page Alpha`, draft |
| Tag | `mcp-bench-v1` | Nom et slug `mcp-bench-v1` |
| Membre | `mcp-bench-v1-member@example.invalid` | Nom `Benchmark Member`, note `fixture-v1`, gratuit |
| Newsletter | `mcp-bench-v1-newsletter` | Nom `MCP Bench V1 Newsletter`, archived, `subscribe_on_signup=false` |
| Article absent | `mcp-bench-v1-does-not-exist` | Vérifier son absence sans création |

Pour les quatre articles, utiliser le HTML
`<p>Synthetic benchmark content.</p>` et l'extrait `fixture-v1`, comme dans le
[protocole existant](../benchmark.md#fixtures-revision-1).
Le tag `mcp-bench-v1` doit porter **exactement ces quatre articles**.
Vérifier les slugs réels, notamment celui de la newsletter, avant de lancer.
Un jeu importé avec des fixtures manquantes n'est pas une baseline valide.

## Grille de la baseline

Chaque ligne correspond à une question du fichier importable. Les valeurs
restent `NA` tant que l'utilisateur n'a pas exécuté et vérifié les tests.

| Cas | Usage | Vérification indépendante | Résultat | Secondes | Tokens réels |
| --- | --- | --- | --- | ---: | ---: |
| R01 | Lecture alpha | Slug, titre, draft exacts | Non exécuté | NA | NA |
| R02 | Lecture bravo | Slug, titre, draft exacts | Non exécuté | NA | NA |
| R03 | Lecture charlie | Slug, titre, draft exacts | Non exécuté | NA | NA |
| R04 | Lecture delta | Slug, titre, draft exacts | Non exécuté | NA | NA |
| R05 | Filtre rouge | Alpha et charlie uniquement | Non exécuté | NA | NA |
| R06 | Filtre bleu | Bravo et delta uniquement | Non exécuté | NA | NA |
| R07 | Agrégation | 4 articles, 4 drafts, 2 rouges, 2 bleus | Non exécuté | NA | NA |
| R08 | Pagination croissante | 4 slugs ; limite 2 respectée dans les appels | Non exécuté | NA | NA |
| R09 | Pagination décroissante | 4 slugs inversés ; limite 2 respectée | Non exécuté | NA | NA |
| R10 | Projection de titres | 4 titres ordonnés ; pas de corps dans la réponse finale | Non exécuté | NA | NA |
| R11 | Lecture page | Slug, titre et draft exacts | Non exécuté | NA | NA |
| R12 | Recherche page | Seulement la page attendue | Non exécuté | NA | NA |
| R13 | Lecture tag | Nom et slug exacts | Non exécuté | NA | NA |
| R14 | Recherche tag | Seulement le tag attendu | Non exécuté | NA | NA |
| R15 | Lecture membre | Seulement le membre synthétique et ses champs | Non exécuté | NA | NA |
| R16 | Recherche membre | Seulement l'email synthétique | Non exécuté | NA | NA |
| R17 | Lecture newsletter | Identité, archived, inscription désactivée | Non exécuté | NA | NA |
| R18 | Recherche newsletter | Seulement le nom attendu | Non exécuté | NA | NA |
| R19 | Ressource absente | Vraie réponse introuvable ; aucune écriture | Non exécuté | NA | NA |
| R20 | Comptage par statut | 4 drafts, 0 published, 0 scheduled | Non exécuté | NA | NA |
| **TOTAL** | **20 cas** | **Aucune mesure disponible** | **Non exécuté** | **NA** | **NA** |

## Particularités des 48 scénarios LAB

- Les scénarios sont indépendants : ne pas supposer que Copilot Studio les
  exécutera dans l'ordre ou partagera leur contexte. Les cas nécessitant une
  cible créent leur propre fixture et utilisent les IDs réellement retournés.
  Cette préparation fait partie du cas, donc de ses appels et de sa durée.
- Le préfixe `studio-20261208` est réservé à ce passage. Pour répéter les
  écritures ou comparer Code Mode, préparer un autre préfixe isolé de même
  longueur. Ne pas relancer aveuglément une mutation après erreur : vérifier
  d'abord les éventuelles écritures partielles.
- Le pack **crée et conserve des fixtures**. Prévoir un inventaire des IDs et
  un nettoyage interactif séparé ; aucune suppression automatique sans
  confirmation humaine n'est prévue.
- Les cas de suppression demandent une confirmation MCP sans fournir
  d'acceptation artificielle. Une évaluation non interactive peut les bloquer.
  Ce résultat teste le refus sûr, **pas une suppression réussie**. Tester le
  vrai chemin d'acceptation dans Preview, sur le seul ID de fixture vérifié.
- T43 et T44 sont volontairement bloqués sans ID de personnel dédié validé.
  La recherche d'une fixture de personnel ne doit jamais devenir un prétexte
  pour modifier ou supprimer un vrai compte ou le propriétaire.
- Les invitations ne sont permises qu'avec SMTP de test confirmé. Les membres
  sont synthétiques et gratuits ; newsletters archivées sans inscription
  automatique ; aucun article ou page ne doit être publié.
- Les ressources roles/invites/tiers/offers étaient indisponibles dans le SDK
  du précédent LAB. Les réponses attendues distinguent leurs erreurs des
  succès, sans garantir que cette limitation est identique dans ce déploiement.
- Newsletter DELETE a précédemment échoué ; signaler les fixtures conservées.
  Aucun outil de lecture des webhooks ou de suppression des images n'existe :
  ne pas inventer une preuve de nettoyage.

Un score de comparaison de texte peut être bon pour une réponse honnête
`BLOCKED` ou `UNSUPPORTED`. Cela **ne transforme pas l'opération en PASS**.
Conserver séparément score de l'évaluateur, résultat fonctionnel et appels
effectivement observés.

## Méthodes de test et mesures

Pour les lectures à réponses JSON fixes, utiliser **Meaning match** ou
**Exact match** selon les contraintes de format. **Answer quality** seul
ne vérifie ni l'identité des fixtures ni la pagination.
Ajouter **Tool use** si le client permet de sélectionner les opérations
Ghost attendues ; le détail des capacités dépend de la connexion.
Pour les IDs générés du pack LAB, éviter Exact match : vérifier la trace et
l'état Ghost, pas une valeur d'ID pré-écrite.

Le jeu en lecture enregistré dans la page partagée conserve **Answer quality**
et ajoute **Meaning match**, avec le seuil affiché par défaut de **50/100**.
Ce seuil est un réglage de l'évaluateur, pas un critère de succès fonctionnel :
vérifier les valeurs JSON, les appels et l'absence d'écritures indépendamment.
Aucune évaluation n'a été lancée.

Consigner une ligne par tentative dans
[results-template.csv](results-template.csv), avec `variant=classic` :

- `outcome` : PASS, FAIL, BLOCKED ou UNSUPPORTED, indépendamment du score de texte.
- `wall_seconds` : soumission jusqu'à réponse finale, retries inclus.
- `approval_seconds` : attente humaine séparée ; ne pas la masquer dans les totaux.
- `mcp_calls` et `mcp_errors` : décompte des appels réellement observés.
- `unexpected_writes` : attendu **0** pour la baseline en lecture.
- Tokens input/output/cache : seulement la télémétrie réellement exposée.
  Si absente, écrire `NA`. Les crédits Copilot et tokens locaux de référence
  ne remplacent pas les tokens du modèle. Ne pas additionner le cache à l'input
  sans connaître la convention de comptage.

Exporter les résultats et conserver les traces assainies hors Git. Ne pas
transmettre d'identifiants, d'emails réels, d'en-têtes d'authentification ou de
données privées. Les résultats de cette expérience Studio restent séparés des
anciens benchmarks HTTP et synthétiques.

Pour une première exploration, un passage des 20 lectures suffit ; pour une
comparaison de performance, prévoir un échauffement non mesuré puis au moins
10 répétitions séquentielles par cas, en conversations indépendantes et avec
fixtures identiques. Ne pas répéter le pack d'écritures automatiquement.
Une nouvelle conversation ne prouve pas un cache modèle froid.
Publier médianes, p95 et taux d'échec avec la taille de l'échantillon.
Une somme de médianes n'est pas une durée totale de session.
Ne pas calculer de tokens/seconde de génération à partir du temps de tâche.

Après le passage classique, sauvegarder les valeurs et **s'arrêter** avant
toute exécution Code Mode. Aucun gain comparatif n'est encore établi.

## Sources

- [Créer/importer un test set Single responses](https://learn.microsoft.com/microsoft-copilot-studio/analytics-agent-evaluation-create)
- [Jeux de conversations : format et limites distincts](https://learn.microsoft.com/microsoft-copilot-studio/analytics-agent-evaluation-multi-turn)
- [Trace d'activité du Microsoft Copilot harness](https://learn.microsoft.com/microsoft-copilot-studio/agents-experience/authoring-activity-trace)

Les étapes de debug varient selon le harness ; utiliser la trace et l'export
effectivement disponibles dans l'agent, sans supposer l'existence de champs
de tokens non affichés.
