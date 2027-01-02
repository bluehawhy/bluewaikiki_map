import {laneGeometry} from './lane-geometry.js?v=lanes3';

self.onmessage=({data:{features,scale}})=>self.postMessage(laneGeometry(features,scale));
