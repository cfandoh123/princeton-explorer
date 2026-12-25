// The campus tour: twenty stops from Nassau Street down to the lake and
// out to the Graduate College. A stop is a named building, or a spot on
// the map where the place is not a building. The notes are short and
// come from general histories of the campus.
export const stops = [
  ['Nassau Hall', 'Finished in 1756, when it held the whole college. The Continental Congress met here in 1783, and the south wall still carries a scar from the Battle of Princeton in 1777.'],
  ['Whig Hall', 'Whig and Clio are twin marble temples of 1893. They house the American Whig-Cliosophic Society, the debating society that traces its start to 1765.', 'Whig and Clio Halls'],
  ['Blair Hall', 'Built in 1897 as the first Collegiate Gothic dormitory on campus. Its arch was the way in from the railway station, which then stood at the foot of the steps.'],
  ['Alexander Hall', 'A round-ended assembly hall of 1894. Richardson Auditorium, inside, is where the university orchestra and glee club perform.'],
  ['East Pyne Hall', 'Opened in 1897 as the university library. The language and literature departments work around its courtyard now.'],
  ['Firestone Library', 'The main library, opened in 1948. Most of its shelves are on three floors below the ground.'],
  ['Princeton University Chapel', 'Completed in 1928 to the design of Ralph Adams Cram. It seats about 2,000 people.', 'University Chapel'],
  ['McCosh Hall', 'Lecture halls since 1907, named for James McCosh, president from 1868 to 1888.'],
  ['Robertson Hall', 'Minoru Yamasaki designed this home of the School of Public and International Affairs, finished in 1965. The Fountain of Freedom plays in the plaza in front.'],
  ['Prospect House', 'An Italianate house of about 1850. The presidents of the university lived here from 1878 to 1968, Woodrow Wilson among them.'],
  ['Princeton University Art Museum', 'The museum reopened in 2025 in a new building of nine linked pavilions.', 'Art Museum'],
  ['Frist Campus Center', 'The campus centre since 2000. It is built around Palmer Physical Laboratory of 1908, where Einstein lectured.'],
  ['Lewis Library', 'The science library, designed by Frank Gehry and opened in 2008.'],
  ['Fine Hall', 'The tower of the mathematics department. The 2015 air survey puts its roof 51 metres above the ground.'],
  ['Princeton Stadium', 'Opened in 1998 on the site of Palmer Stadium of 1914. Football is played on Powers Field.'],
  ['Jadwin Gymnasium', 'The home of Princeton basketball since 1969.'],
  [[470, 800], 'Andrew Carnegie paid for the dam that made this lake in 1906, so that the crews had somewhere to row.', 'Lake Carnegie'],
  [[-190, 190], 'Whitman College opened in 2007. It was built in stone in the Collegiate Gothic manner, a century after Blair Hall.', 'Whitman College'],
  ['McCarter Theater Center', 'Opened in 1930 as a home for the shows of the Triangle Club.', 'McCarter Theatre'],
  ['Old Graduate College', 'Opened in 1913 as a residential college for graduate students. Cleveland Tower, 173 feet high, is a memorial to President Grover Cleveland.', 'Graduate College'],
]

// Each stop resolved against the named places: the building's own entry
// when there is one, so that the card on the ground shows the same note.
export function tour(named) {
  const byName = new Map(named.map((place) => [place.name, place]))
  return stops.flatMap(([where, note, title]) => {
    const place = typeof where === 'string' ? byName.get(where) : { name: title, x: where[0], z: where[1], area: 0 }
    if (!place) return []
    return [Object.assign(place, { note, title: title ?? place.name })]
  }).map((place, i, all) => Object.assign(place, { stop: i, of: all.length }))
}
