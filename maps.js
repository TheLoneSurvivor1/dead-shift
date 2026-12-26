/* Dead Shift — map layouts. Every map is a 40 x 40 grid split into four zones (A top-left, B top-right,
   C bottom-left, D bottom-right) by fences on row 20 and column 20. Each map puts its gates in its own places.
   doors: [id, [[x, y], [x, y]], cost, [zone, zone]]  the gate tiles sit on row 20 or column 20
   trap: { at: [x, y], kind: 'fire' | 'steam' | 'purge', cost, name }  quest: how the 3 skulls are woken
   ('shoot' them, 'knife' them, or shoot them in 'order'); hazard: 'blizzard' or none
   walls: [x0, y0, x1, y1, type]  1 = solid block, 2 = building, (3 = gate, 4 = fence are set by the engine)
   ground: [x0, y0, x1, y1, value]  0 = plain ground, 1 = path, 2 = third floor texture (frozen lake etc.)
   core: the gameplay props, always in this order: 2 wall guns, 3 generators, 5 perks, crate, forge, 3 skulls, pedestal */
window.DS_MAPS = {
  town: {
    id: 'town', name: 'Dead Town', short: 'DEAD TOWN', blurb: 'Night-time farm town',
    zone: { A: 'Main Street', B: 'Hollow Farm', C: 'Junkyard', D: 'Old Chapel' },
    spawn: [11.5, 11.8], fog: [14, 16, 30], skyTop: '#0b0b1c', amb: 1, mini: ['#1e2a1a', '#2c2b2e'],
    txt: { r1: 'They come out of the ground. Find the generators.', power: 'The streetlights buzz on. The dark has eyes.', gen: 'Pull-start generator', egg: 'Something waits on Main Street…', quest: 'Three skulls glow in the dark. Shoot them.' },
    walls: [[2, 2, 6, 6, 1], [13, 2, 17, 5, 1], [2, 13, 5, 17, 1], [13, 13, 17, 17, 1],
      [24, 3, 28, 6, 2], [32, 3, 35, 5, 2], [33, 12, 37, 16, 2],
      [3, 24, 7, 26, 4], [13, 32, 17, 37, 1], [2, 31, 4, 33, 4],
      [30, 30, 36, 35, 1], [23, 31, 25, 32, 2]],
    ground: [[1, 9, 38, 10, 1], [9, 1, 10, 38, 1], [21, 25, 38, 25, 1]],
    doors: [['a', [[20, 9], [20, 10]], 750, ['A', 'B']], ['b', [[9, 20], [10, 20]], 750, ['A', 'C']], ['c', [[29, 20], [30, 20]], 1000, ['B', 'D']], ['d', [[20, 29], [20, 30]], 1250, ['C', 'D']]],
    trap: { at: [21.6, 27.5], kind: 'fire', cost: 1000, name: 'Fire barrels' },
    quest: 'shoot', hazard: null,
    core: {
      buy: [[15.5, 6.45, 'smg'], [26, 7.45, 'shotgun']],
      gen: [[36.5, 8.5], [2.5, 36.6], [37, 23.5]],
      perk: [[4, 7.5, 'revive'], [30.5, 17.6, 'legs'], [15, 30.55, 'iron'], [37.4, 37.4, 'quick'], [21.6, 12, 'rapid']],
      crate: [5, 27.6], forge: [26.5, 26.5],
      skull: [[37.6, 1.5], [18.6, 38.4], [34, 36.45]], pedestal: [11.5, 7.6]
    },
    decor: {
      tree: [[23, 12], [27, 15.5], [31, 9], [37, 2.8], [22.5, 17], [23, 23.5], [25.5, 35.5], [28.5, 28.5], [33, 26.5], [37.5, 28.5], [22.5, 37], [35, 22], [3, 11.8], [7.5, 16.5], [12.2, 23.5], [17.5, 27], [29, 37.5]],
      car: [[15.5, 9.5], [30, 12.5], [12.5, 28.5], [4.5, 35], [8.5, 37.3], [27.5, 22.5]],
      barrel: [[2, 23], [8.5, 23.4], [22, 2], [29, 1.8], [18.5, 21.5], [16.8, 18.6]],
      lamp: [[8.3, 8.3], [11.7, 8.3], [8.3, 15], [18, 11.7], [25, 11.7], [34, 8.3], [11.7, 25], [8.3, 33], [28, 24], [24, 27.5], [29, 33], [36, 18.5]]
    }
  },
  ice: {
    id: 'ice', name: 'Frostbite Outpost', short: 'FROSTBITE', blurb: 'Snowed-in polar base',
    zone: { A: 'Base Camp', B: 'Frozen Lake', C: 'Ice Caves', D: 'Radar Station' },
    spawn: [11.5, 11.8], fog: [18, 30, 50], skyTop: '#040918', amb: 0.8, mini: ['#2a3a4e', '#4a5a6e'],
    txt: { r1: 'They claw up through the snow. Find the generators.', power: 'The floodlights flicker on over the snow.', gen: 'Pull-start generator', egg: 'Something waits at Base Camp…', quest: 'Three skulls are frozen solid. A bullet won\'t thaw them. Try a blade.' },
    walls: [[2, 2, 7, 5, 2], [13, 2, 17, 6, 2], [2, 13, 6, 16, 2], [14, 14, 17, 17, 2],
      [24, 2, 26, 4, 1], [33, 2, 37, 4, 1], [23, 14, 25, 17, 1], [34, 13, 37, 15, 1],
      [2, 23, 5, 25, 1], [13, 22, 17, 24, 1], [2, 30, 6, 32, 1], [12, 30, 14, 37, 1], [16, 33, 18, 35, 1], [5, 35, 7, 37, 1],
      [30, 30, 36, 34, 2], [24, 23, 26, 26, 1], [33, 23, 37, 25, 2], [23, 33, 26, 36, 1]],
    ground: [[1, 9, 38, 10, 1], [9, 1, 10, 38, 1], [21, 27, 38, 28, 1], [27, 6, 36, 12, 2]],
    doors: [['a', [[20, 16], [20, 17]], 1000, ['A', 'B']], ['c', [[35, 20], [36, 20]], 1250, ['B', 'D']], ['d', [[20, 36], [20, 37]], 1500, ['C', 'D']]],
    trap: { at: [34, 22.4], kind: 'steam', cost: 1000, name: 'Steam vent' },
    quest: 'knife', hazard: 'blizzard',
    core: {
      buy: [[15, 7.45, 'smg'], [25, 5.45, 'shotgun']],
      gen: [[36.5, 8.5], [3, 28.5], [37, 28.5]],
      perk: [[4, 6.5, 'revive'], [30, 16.5, 'legs'], [15, 28, 'iron'], [37.4, 37.4, 'quick'], [27, 10, 'rapid']],
      crate: [6.5, 27.6], forge: [27.5, 29.5],
      skull: [[37.6, 1.5], [18.6, 38.4], [34, 36.45]], pedestal: [11.5, 7.6]
    },
    decor: {
      tree: [[3, 11.5], [7.5, 17.5], [12.5, 17.5], [18.5, 8.5], [22.5, 8], [30, 3], [37.5, 18], [22.5, 21.5], [29, 22.5], [33.5, 37.5], [27.5, 37.5], [2.5, 38], [8.5, 30.5], [17.5, 29]],
      car: [[15.5, 11.5], [37, 11], [16, 26.5], [28, 32.5]],
      barrel: [[2, 8], [11, 2], [22, 2], [31.5, 17.5], [2, 21.5], [11.5, 38], [22.5, 38], [37.5, 21.5]],
      lamp: [[8.3, 8.3], [11.7, 8.3], [8.3, 15], [18, 11.7], [26, 8.3], [32, 13], [11.7, 25], [8.3, 33], [22, 28.5], [30, 26.5], [28.5, 37.5], [37.6, 32]]
    }
  },
  shuttle: {
    id: 'shuttle', name: 'Dead Orbit', short: 'DEAD ORBIT', blurb: 'Space shuttle in orbit',
    zone: { A: 'Flight Deck', B: 'Cargo Bay', C: 'Engine Room', D: 'Airlock' },
    spawn: [11.5, 11.8], fog: [8, 10, 22], skyTop: '#020208', amb: 0.55, mini: ['#1f242c', '#3a3f47'],
    txt: { r1: 'They crawl out of the vents. Find the power cells.', power: 'The deck lights hum back to life. Something stirs in the dark.', gen: 'Reboot power cell', egg: 'Something waits on the Flight Deck…', quest: 'Three skulls hum in sequence. Shoot them in order, the brightest first.' },
    walls: [[2, 2, 6, 3, 2], [13, 2, 17, 3, 2], [2, 13, 4, 17, 1], [14, 13, 17, 15, 2],
      [24, 4, 25, 5, 1], [29, 4, 30, 5, 1], [34, 4, 35, 5, 1], [24, 14, 25, 15, 1], [29, 14, 30, 15, 1], [34, 14, 35, 15, 1],
      [2, 23, 6, 27, 1], [13, 23, 17, 26, 1], [2, 32, 5, 37, 1], [12, 32, 17, 34, 2],
      [30, 30, 36, 31, 1], [30, 34, 36, 35, 1], [23, 23, 26, 24, 2], [33, 23, 37, 25, 1]],
    ground: [[1, 9, 38, 10, 1], [9, 1, 10, 38, 1], [21, 27, 38, 28, 1], [30, 32, 36, 33, 1]],
    doors: [['b', [[3, 20], [4, 20]], 750, ['A', 'C']], ['d', [[20, 22], [20, 23]], 1000, ['C', 'D']], ['c', [[33, 20], [34, 20]], 1250, ['B', 'D']], ['a', [[20, 3], [20, 4]], 2000, ['A', 'B']]],
    trap: { at: [22.5, 27.5], kind: 'purge', cost: 1500, name: 'Airlock purge' },
    quest: 'order', hazard: null,
    core: {
      buy: [[15.5, 4.45, 'smg'], [24.5, 6.45, 'shotgun']],
      gen: [[36.5, 8.5], [3, 29.5], [37, 28.5]],
      perk: [[4, 4.5, 'revive'], [30.5, 17.6, 'legs'], [15, 28.5, 'iron'], [37.4, 37.4, 'quick'], [32.5, 10.5, 'rapid']],
      crate: [7.5, 29.5], forge: [28.5, 26.5],
      skull: [[37.6, 1.5], [18.6, 38.4], [33, 32.9]], pedestal: [11.5, 7.6]
    },
    decor: {
      car: [[27, 9.5], [32, 7.5], [27, 12], [37, 17.5], [22.5, 18], [16.5, 37], [7, 38]],
      barrel: [[2, 6], [8, 2], [18.5, 2], [22, 2], [35, 2], [2, 21.5], [11, 29], [22, 37.5], [37.5, 21.5], [29, 37.5]],
      lamp: [[8.3, 8.3], [11.7, 8.3], [8.3, 15], [18, 11.7], [27, 2.5], [32, 17], [11.7, 21.5], [8.3, 33], [22, 30], [31, 26.5], [37, 33], [26, 37]]
    }
  }
};
window.DS_MAP_ORDER = ['town', 'ice', 'shuttle'];
