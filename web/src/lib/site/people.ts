// The people of IDTrack as its paper names them, in its order: one line each, so that a name is added or taken here
// alone.

export const PLACES = {
  icb: "Institute of Computational Biology, Computational Health Center, Helmholtz Munich, Neuherberg, Germany",
  lifeSciences: "TUM School of Life Sciences Weihenstephan, Technical University of Munich, Freising, Germany",
  cit: "TUM School of Computation, Information and Technology, Technical University of Munich, Garching, Germany",
  mathematics:
    "Department of Mathematics, TUM School of Computation, Information and Technology, Technical University of Munich, Garching, Germany",
} as const;

interface Person {
  name: string;
  at: readonly (keyof typeof PLACES)[];
}

export const PEOPLE: readonly Person[] = [
  { name: "Kemal Inecik", at: ["icb", "lifeSciences"] },
  { name: "Erkmen Erken", at: ["icb"] },
  { name: "Alessandro Vitriolo", at: ["icb"] },
  { name: "James Ho Wa Li", at: ["icb", "cit"] },
  { name: "Fabian J. Theis", at: ["icb", "mathematics"] },
];
