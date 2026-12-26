# Critical power in cycling

26 Dec 2026 · @You

Critical power (CP) describes hard efforts of about 2–15 minutes well, but it cannot by itself predict a 1–5 hour ride. For that, a rider needs a model that lets power keep falling with time, plus an allowance for fatigue.

## The concept

The standard model has two parameters: **P = CP + W′/t**. CP is the boundary between steady-state and non-steady-state exercise. W′ is the fixed amount of work (in joules) available above it.

Both are estimated from three or more maximal efforts, the shortest [2–5 minutes and the longest 12–15](https://pmc.ncbi.nlm.nih.gov/articles/PMC8783871/). The equation implies that power at CP lasts forever. In practice it lasts [about 20–40 minutes](https://pmc.ncbi.nlm.nih.gov/articles/PMC8783871/), so the model overestimates longer efforts.

## Estimating power for 1–5 hours

Published models take two routes:

- **Logarithmic decline: P = a − b·ln(t).** Péronnet and Thibault (1989) start the decline at maximal aerobic power. The [omni-domain model](https://www.semanticscholar.org/paper/Development-and-field-validation-of-an-omni-domain-Puchowicz-Baker/59dff32964c14cc9437b51c5b80bcc9cc65d62ef) (2020) keeps CP and W′ and starts it at time to exhaustion at CP. Its time-trial error was 7 ± 5%, in only nine cyclists.
- **Power law: P = S·t^(−k).** In data from [5,805 cyclists](https://link.springer.com/article/10.1007/s00421-023-05274-5), it matched the CP model at 2–15 minutes and beat it outside that range. It needs only two parameters, but handles recovery between surges poorly.

The table tests all three on the [median power records of 144 male professionals](https://velo2max.com/wp-content/uploads/2024/08/ijspp-article-p701.pdf). Each model was fitted only to the 5-, 10- and 20-minute values. The fits are this article’s own calculation, not a published result.

| Duration | Recorded (W/kg) | CP model | Power law | Logarithmic |
| --- | --- | --- | --- | --- |
| 1 h | 5.15 | 5.84 (+13%) | 5.30 (+3%) | 5.18 (+1%) |
| 2 h | 4.70 | 5.78 (+23%) | 4.90 (+4%) | 4.67 (−1%) |
| 3 h | 4.45 | 5.76 (+30%) | 4.68 (+5%) | 4.37 (−2%) |
| 4 h | 4.24 | 5.75 (+36%) | 4.53 (+7%) | 4.15 (−2%) |
| 5 h | No data | 5.75 | 4.41 | 3.99 |

These records imply a rule of thumb: 2, 3 and 4 hours are ridden at about 91%, 86% and 82% of one-hour power. Individuals will differ, and many long training rides are not maximal.

## Fatigue lowers CP during the ride

CP is not constant over a long ride, and resistance to its decline is called durability.

- **Time and fuel:** CP was unchanged after 80 minutes of heavy riding but [9% lower after 2 hours](https://pubmed.ncbi.nlm.nih.gov/31295069/) (260 to 236 W). Taking 60 g/h of carbohydrate prevented most of that loss.
- **Individual spread:** across such studies the drop ranged from [about 1% to 31%](https://repository.londonmet.ac.uk/10267/3/Durability_endurance_performance_WITHOUTChangesHighlighted.pdf).
- **Intensity:** in 14 professionals, about 2,000 kJ of hard work [cut W′ by 3 kJ](https://www.researchgate.net/publication/378910099_The_intensity_rather_than_the_quantity_of_prior_work_determines_the_subsequent_downward_shift_in_the_power_duration_relationship_in_professional_cyclists). A similar amount of easy riding had no significant effect.
- **Link to the curve:** in 50 professionals, the slope of the logarithmic model was [associated with the loss of aerobic power](https://www.jsc-journal.com/index.php/JSC/article/view/1175) after prior work. That loss averaged 14% after 50 kJ/kg.

## Making an estimate

1. Use CP and W′ for climbs, attacks and efforts up to about 20–30 minutes.
2. For longer rides, fit a power law and a logarithmic curve to recent maximal efforts, including at least one of 60 minutes or more. Treat the gap between them as the uncertainty.
3. Check the result against a real long ride at race fuelling. For a hard finish, use best efforts recorded after 2,000 kJ or more, not fresh ones.

The evidence is thin beyond 2 hours. A 2022 review called research on [power below CP limited](https://pmc.ncbi.nlm.nih.gov/articles/PMC8783871/), and this search found no controlled validation of any model at 3–5 hours. Most of the data come from trained men, and 5-hour figures are extrapolations.
