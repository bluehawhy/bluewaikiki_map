import {laneGeometry} from './lane-geometry.js?v=stable4';

self.onmessage=({data:{features,scale,previous}})=>self.postMessage(laneGeometry(features,scale,previous));
