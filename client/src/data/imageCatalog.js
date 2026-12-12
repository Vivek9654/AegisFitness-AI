// Exact slug-to-asset mapping. Missing local files intentionally render the
// accessible fallback instead of borrowing an unrelated catalog image.
const exerciseKeys = ['bodyweight-squat', 'chair-sit-to-stand', 'glute-bridge', 'wall-push-up', 'incline-push-up', 'resistance-band-row', 'band-external-rotation', 'standing-calf-raise', 'march-in-place', 'brisk-walk', 'dead-bug', 'bird-dog', 'yoga-cat-cow', 'seated-march', 'step-up', 'dumbbell-row', 'overhead-press', 'hinge-without-load', 'stationary-cycling'];
const foodKeys = ['oats-porridge', 'poha', 'idli-sambar', 'besan-chilla', 'dal-rice', 'rajma-rice', 'chole-roti', 'vegetable-khichdi', 'curd-rice', 'paneer-bhurji-roti', 'sprouted-moong-salad', 'roasted-chana', 'fruit-and-nuts', 'vegetable-upma', 'egg-curry-rice', 'chicken-curry-roti', 'fish-curry-rice', 'wheat-atta-raw', 'semolina-raw', 'poha-rice-flakes-dry', 'rice-milled-raw', 'bengal-gram-dal-dry', 'green-gram-dal-dry', 'lentil-dal-dry'];
const productKeys = ['resistance-band-set', 'yoga-mat', 'adjustable-skipping-rope', 'adjustable-dumbbell-pair', 'foam-roller', 'badminton-racket', 'cricket-batting-gloves', 'football', 'swim-goggles', 'stainless-water-bottle'];

export const imageCatalog = Object.freeze({
  exercise: Object.freeze(Object.fromEntries(exerciseKeys.map((key) => [key, `/images/exercises/${key}.jpg`]))),
  food: Object.freeze(Object.fromEntries(foodKeys.map((key) => [key, `/images/foods/${key}.jpg`]))),
  product: Object.freeze(Object.fromEntries(productKeys.map((key) => [key, `/images/products/${key}.jpg`]))),
  yoga: Object.freeze({
    'downward-facing-dog': '/images/yoga/downward-dog.jpg',
    'warrior-ii': '/images/yoga/warrior-ii.jpg',
    'tree-pose': '/images/yoga/tree-pose.jpg',
    'cobra-pose': '/images/yoga/cobra-pose.jpg',
    'childs-pose': '/images/yoga/childs-pose.jpg',
    'yoga-cat-cow': '/images/yoga/cat-cow.jpg',
  }),
});

export function imageFor(kind, key) {
  return imageCatalog[kind]?.[key] ?? null;
}
