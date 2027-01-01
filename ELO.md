# ELO de Padel ELO

> Reconstruido el 2026-11-29. El original se perdió; los valores por defecto son propuestas y se pueden cambiar por grupo (`Group.eloConfig`).
> Implementación: `packages/shared/src/elo/engine.ts` (pura, determinista, con tests).

## 1. Ámbitos

Cada grupo lleva **dos ELO** por jugador:

- **Histórico** (`seasonId = null`): todos los partidos del grupo, desde el primero.
- **Por temporada** (`seasonId = <id>`): solo los partidos cuya fecha cae en `[startDate, endDate)` de esa temporada.

Un partido fuera de toda temporada solo impacta en el histórico.

Las temporadas de un grupo no se superponen. Un ADMIN las maneja con días de calendario en la zona horaria del grupo (`Group.timezone`). `startDay` y `endDay` son el primer y el último día incluidos. En la base se guardan como instantes: `startDate` a las 00:00 del primer día y `endDate` a las 00:00 del día siguiente al último.

| Ruta | Quién | Qué hace |
|---|---|---|
| `GET /groups/:id/seasons` | miembro | De la más nueva a la más vieja, con días, `eloConfig` y cantidad de partidos. |
| `GET /groups/:id/elo-config` | miembro | `eloConfig` del grupo: la sugerencia para una temporada nueva. |
| `POST /groups/:id/seasons` `{name, startDay, endDay, resetMode, eloConfig}` | ADMIN | Crea y recalcula. 409 si se superpone. |
| `PATCH /groups/:id/seasons/:seasonId` (mismo cuerpo) | ADMIN | Edita. Recalcula solo si cambian fechas, reset o `eloConfig`. |
| `DELETE /groups/:id/seasons/:seasonId` | ADMIN | Borra y recalcula. Sus partidos siguen contando en el histórico. |

## 2. Rating inicial

Todo jugador arranca en **1000** (`initialRating`).

Al empezar una temporada:

- `FULL`: vuelve a `initialRating`.
- `SOFT`: `initial + (histórico − initial) · softResetFactor`, tomando el histórico justo antes de su primer partido en la temporada.

## 3. Calibración

Los primeros `calibrationMatches` partidos (**5**) de cada jugador **en cada ámbito** suman o restan un valor fijo: **±20** (`calibrationPoints`), sin importar rivales, margen ni dobles faltas.

## 4. Fórmula después de la calibración

Equipo = promedio de los ratings de sus dos jugadores.

```
esperado  = 1 / (1 + 10^((R_rival − R_propio) / 400))
margen    = 1 + marginWeight · |gamesA − gamesB| / (gamesA + gamesB)
delta     = K · margen · (resultado − esperado) − penalizaciónDF
```

- `resultado`: 1 si gana, 0 si pierde (en pádel no hay empates).
- `K` = **24**, `marginWeight` = **0.5**, así que el margen va de ×1 a ×1.5.
- Los dos compañeros reciben el mismo delta base. La penalización es individual: `min(doblesFaltas · 0.5, 3)`.

## 5. Recálculo

`PlayerRating` y `RatingChange` son derivados. Ante cualquier alta, edición o baja de un partido, temporada o torneo:

1. Se toma el lock del grupo (`pg_advisory_xact_lock`).
2. Se reproduce la historia completa, ordenada por `(fecha, partidos antes que bonus, id)`.
3. Se reemplazan `PlayerRating`, `RatingChange` y `Match.seasonId` en la misma transacción.

`seq` numera los cambios en el orden en que se aplicaron.

**Bonus de torneo:** al terminar un torneo, campeones y subcampeones suman `bonusChampion` / `bonusRunnerUp` en el histórico y en la temporada vigente (`RatingChange.kind = TOURNAMENT_BONUS`).

## 6. `eloConfig`

Hay dos niveles, y los dos los edita un **ADMIN** del grupo:

- **`Group.eloConfig`** rige el **histórico** y es la sugerencia para las temporadas nuevas.
- **`Season.eloConfig`** se precarga con la del grupo al crear la temporada y se puede editar. Solo afecta a esa temporada.

Cualquier cambio de configuración dispara un recálculo completo. Los valores de abajo son los defaults sugeridos.

| Clave | Default | Qué hace |
|---|---|---|
| `initialRating` | 1000 | Rating de arranque |
| `calibrationMatches` | 5 | Partidos de calibración por ámbito |
| `calibrationPoints` | 20 | ± fijo en calibración |
| `kFactor` | 24 | K después de calibrar |
| `marginWeight` | 0.5 | Peso del margen de games |
| `doubleFaultPenalty` | 0.5 | Puntos por doble falta |
| `maxDoubleFaultPenalty` | 3 | Tope por partido |
| `softResetFactor` | 0.5 | Cuánto del histórico se hereda en temporada SOFT |
