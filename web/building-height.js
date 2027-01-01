// OpenMapTiles stores the roof elevation above ground, including the base.
// Keep the wall mesh, windows, selection highlight and GL roofs on one scale.
const MAX_ROOF=1000, MIN_WALL=2, DEFAULT_HEIGHT=6;
export function buildingLevels(p={}) {
  const raw=Number(p.render_height);
  const top=Number.isFinite(raw) && raw>0 && raw<=MAX_ROOF ? Math.max(MIN_WALL,raw) : DEFAULT_HEIGHT;
  const low=Number(p.render_min_height);
  const base=low>0 && low<top ? Math.min(low,top-MIN_WALL) : 0;
  return {base,top};
}

const raw=['to-number',['get','render_height'],0];
const low=['to-number',['get','render_min_height'],0];
const top=['case',['all',['>',raw,0],['<=',raw,MAX_ROOF]],['max',MIN_WALL,raw],DEFAULT_HEIGHT];
const base=['case',['all',['>',low,0],['<',low,top]],['min',low,['-',top,MIN_WALL]],0];
const scale=value=>['interpolate',['linear'],['zoom'],14,0,15.5,value];
export const extrusionLevels={
  'fill-extrusion-height':scale(top),
  'fill-extrusion-base':scale(base),
};
export const visibleBuilding=['!', ['in',['to-string',['get','hide_3d']],['literal',['true','1']]]];
