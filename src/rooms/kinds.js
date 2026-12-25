import { chamber, chapel, lectureHall, theatre } from './halls'
import { dorm, lounge, precept, readingRoom } from './study'
import { atrium, cafe, diningHall, gallery } from './public'
import { boathouse, court, pool, rink } from './sport'
import { dome, lab } from './science'

// Every kind of room the campus has. A plan names one and passes options.
export const kinds = {
  atrium, boathouse, cafe, chamber, chapel, court, diningHall, dome, dorm, gallery, lab, lectureHall, lounge, pool, precept,
  readingRoom, rink, theatre,
}
