// Kanji Canvas © 2019–2024 Dominik Klein and © 2020 Seth Clydesdale, MIT.
// https://github.com/asdfjkl/kanjicanvas
// Matching functions extracted from upstream. See LICENSE-kanjicanvas.txt.
export const KanjiCanvas = {};

KanjiCanvas.euclid = function (x1y1, x2y2) {
      var a = x1y1[0] - x2y2[0];
      var b = x1y1[1] - x2y2[1];
      var c = Math.sqrt( a*a + b*b );
      return c;
  };

KanjiCanvas.extractFeatures = function (kanji, interval) {
      var extractedPattern = new Array();
      var nrStrokes = kanji.length;
      for(var i = 0;i<nrStrokes;i++) {
          var stroke_i = kanji[i];
          var extractedStroke_i = new Array();
          var dist = 0.0;
          var j = 0;
          while(j < stroke_i.length) {
              // always add first point
              if(j==0) {
                    var x1y1 = stroke_i[0];
                  extractedStroke_i.push(x1y1);
              }
              if(j > 0) {
                  var x1y1 = stroke_i[j-1];
                  var x2y2 = stroke_i[j];
                  dist += KanjiCanvas.euclid(x1y1, x2y2);
              }
              if((dist >= interval) && (j>1)) {
                  dist = dist - interval;
                  var x1y1 = stroke_i[j];
                  extractedStroke_i.push(x1y1);
              }
              j++;
          }
          // if we so far have only one point, always add last point
          if(extractedStroke_i.length == 1) {
              var x1y1 = stroke_i[stroke_i.length-1];
              extractedStroke_i.push(x1y1);
          } else {
              if(dist > (0.75 * interval)) {
                  var x1y1 = stroke_i[stroke_i.length-1];
                  extractedStroke_i.push(x1y1);
              }
          }
          extractedPattern.push(extractedStroke_i);
      }
      return extractedPattern;
   };

KanjiCanvas.endPointDistance = function (pattern1, pattern2) {
       var dist = 0;
       var l1 = typeof pattern1 == 'undefined' ? 0 : pattern1.length;
       var l2 = typeof pattern2 == 'undefined' ? 0 : pattern2.length;
       if(l1 == 0 || l2 == 0) {
          return 0;
       } else {
           var x1y1 = pattern1[0];
           var x2y2 = pattern2[0];
           dist += (Math.abs(x1y1[0] - x2y2[0]) + Math.abs(x1y1[1] - x2y2[1]));
           x1y1 = pattern1[l1-1];
           x2y2 = pattern2[l2-1];
           dist += (Math.abs(x1y1[0] - x2y2[0]) + Math.abs(x1y1[1] - x2y2[1]));
       }
       return dist;
   };

KanjiCanvas.initialDistance = function (pattern1, pattern2) {
       var l1 = pattern1.length;
       var l2 = pattern2.length;
       var lmin = Math.min(l1,l2);
       var lmax = Math.max(l1,l2);
       var dist = 0;
       for(var i = 0; i<lmin;i++) {
           var x1y1 = pattern1[i];
           var x2y2 = pattern2[i];
           dist += (Math.abs(x1y1[0] - x2y2[0]) + Math.abs(x1y1[1] - x2y2[1]));
       }
       return dist * (lmax / lmin);
   };

KanjiCanvas.getLargerAndSize = function (pattern1, pattern2) {
       var l1 = typeof pattern1 == 'undefined' ? 0 : pattern1.length;
       var l2 = typeof pattern2 == 'undefined' ? 0 : pattern2.length;
       // definitions as in paper
       // i.e. n is larger
       var n = l1;
       var m = l2;
       var k1 = pattern1;
       var k2 = pattern2;
       if(l1 < l2) {
           m = l1;
           n = l2;
           k1 = pattern2;
           k2 = pattern1;
       }
       return [k1,k2,n,m];
   };

KanjiCanvas.wholeWholeDistance = function (pattern1, pattern2) {
       // [k1, k2, n, m]
       // a[0], a[1], a[2], a[3]
       var a = KanjiCanvas.getLargerAndSize(pattern1, pattern2);
       var dist = 0;
       for(var i = 0; i<a[3];i++) {
           KanjiCanvas.j_of_i = parseInt(parseInt(a[2]/a[3]) * i);
           var x1y1 = a[0][KanjiCanvas.j_of_i];
           var x2y2 = a[1][i];
           dist += (Math.abs(x1y1[0] - x2y2[0]) + Math.abs(x1y1[1] - x2y2[1]));
       }
       return parseInt(dist/a[3]);
   };

KanjiCanvas.initStrokeMap = function (pattern1, pattern2, distanceMetric) {
       // [k1, k2, n, m]
       // a[0], a[1], a[2], a[3]
       var a = KanjiCanvas.getLargerAndSize(pattern1, pattern2);
       // larger is now k1 with length n
       var map = new Array();
       for(var i=0;i<a[2];i++) {
          map[i] = -1;
       }
       var free = new Array();
       for(var i=0;i<a[2];i++) {
          free[i] = true;
       }
       for(var i=0;i<a[3];i++) {
           KanjiCanvas.minDist = 10000000;
           KanjiCanvas.min_j = -1;
           for(var j=0;j<a[2];j++) {
               if(free[j] == true) {
                   var d = distanceMetric(a[0][j],a[1][i]);
                     if(d < KanjiCanvas.minDist) {
                       KanjiCanvas.minDist = d;
                       KanjiCanvas.min_j = j;
                   }
               }
           }
           free[KanjiCanvas.min_j] = false;
           map[KanjiCanvas.min_j] = i;
       }
       return map;
    };

KanjiCanvas.getMap = function (pattern1, pattern2, distanceMetric) {
       // [k1, k2, n, m]
       // a[0], a[1], a[2], a[3]
       var a = KanjiCanvas.getLargerAndSize(pattern1, pattern2);
       // larger is now k1 with length n
       var L = 3;
       var map = KanjiCanvas.initStrokeMap(a[0], a[1], distanceMetric);
       for(var l=0;l<L;l++) {
           for(var i=0;i<map.length;i++) {
               if(map[i] != -1) {
                   KanjiCanvas.dii = distanceMetric(a[0][i], a[1][map[i]]);
                   for(var j=0;j<map.length;j++) {
                       // we need to check again, since
                       // manipulation of map[i] can occur within
                       // the j-loop
                       if(map[i] != -1) {
                           if(map[j] != -1) {
                              var djj = distanceMetric(a[0][j],a[1][map[j]]);
                              var dij = distanceMetric(a[0][j],a[1][map[i]]);
                              var dji = distanceMetric(a[0][i],a[1][map[j]]);
                              if(dji + dij < KanjiCanvas.dii + djj) {
                                  var mapj = map[j];
                                  map[j] = map[i];
                                  map[i] = mapj;
                                  KanjiCanvas.dii = dij;
                              }
                           } else {
                               var dij = distanceMetric(a[0][j], a[1][map[i]]);
                               if(dij < KanjiCanvas.dii) {
                                  map[j] = map[i];
                                  map[i] = -1;
                                  KanjiCanvas.dii = dij;
                                }
                           }
                       }
                   }
               }
           }
       }
       return map;
    };

KanjiCanvas.completeMap = function (pattern1, pattern2, distanceMetric, map) {
       // [k1, k2, _, _]
       // a[0], a[1], a[2], a[3]
        var a = KanjiCanvas.getLargerAndSize(pattern1, pattern2);
        if(!map.includes(-1)) {
            return map;
        }
        // complete at the end
        var lastUnassigned = map[map.length];
        var mapLastTo = -1;
        for(var i = map.length -1; i>=0;i--) {
            if(map[i] == -1) {
                lastUnassigned = i;
            } else {
                mapLastTo = map[i];
                break;
            }
        }
        for(var i=lastUnassigned;i<map.length;i++) {
            map[i] = mapLastTo;
        }
        // complete at the beginning
        var firstUnassigned = -1;
        var mapFirstTo = -1;
        for(var i = 0;i<map.length;i++) {
            if(map[i] == -1) {
                firstUnassigned = i;
            } else {
                mapFirstTo = map[i];
                break;
            }
        }
        for(var i=0;i<=firstUnassigned;i++) {
            map[i] = mapFirstTo;
        }
        // for the remaining unassigned, check
        // where to "split"
        for(var i=0;i<map.length;i++) {
            if(i+1 < map.length && map[i+1] == -1) {
               // we have a situation like this:
               //   i       i+1   i+2   ...  i+n
               //   start   -1    ?     -1   stop
               var start = i;

               var stop = i+1;
               while(stop<map.length && map[stop] == -1) {
                  stop++;
               }

               var div = start;
               var max_dist = 1000000;
               for(var j=start;j<stop;j++) {
                   var stroke_ab = a[0][start];
                   // iteration of concat, possibly slow
                   // due to memory allocations; optimize?!
                     for(var temp=start+1;temp<=j;temp++) {
                       stroke_ab = stroke_ab.concat(a[0][temp]);
                    }
                   var stroke_bc = a[0][j+1];

                   for(var temp=j+2;temp<=stop;temp++) {
                       stroke_bc = stroke_bc.concat(a[0][temp]);
                   }

                   var d_ab = distanceMetric(stroke_ab, a[1][map[start]]);
                   var d_bc = distanceMetric(stroke_bc, a[1][map[stop]]);
                   if(d_ab + d_bc < max_dist) {
                       div = j;
                       max_dist = d_ab + d_bc;
                   }
               }
               for(var j=start;j<=div;j++) {
                   map[j] = map[start];
               }
               for(var j=div+1;j<stop;j++) {
                   map[j] = map[stop];
               }
            }
        }
    return map;
    };

KanjiCanvas.computeDistance = function (pattern1, pattern2, distanceMetric, map) {
         // [k1, k2, n, m]
         // a[0], a[1], a[2], a[3]
         var a = KanjiCanvas.getLargerAndSize(pattern1, pattern2);
         var dist = 0.0;
         var idx = 0;
         while(idx < a[2]) {
             var stroke_idx = a[1][map[idx]];
             var start = idx;
             var stop  = start+1;
             while(stop<map.length && map[stop] == map[idx]) {
                  stop++;
             }
             var stroke_concat = a[0][start];
             for(var temp=start+1;temp<stop;temp++) {
                stroke_concat = stroke_concat.concat(a[0][temp]);
             }
             dist += distanceMetric(stroke_idx, stroke_concat);
             idx = stop;
         }
         return dist;
    };

KanjiCanvas.computeWholeDistanceWeighted = function (pattern1, pattern2, map) {
         // [k1, k2, n, m]
         // a[0], a[1], a[2], a[3]
         var a = KanjiCanvas.getLargerAndSize(pattern1, pattern2);
         var dist = 0.0;
         var idx = 0;
         while(idx < a[2]) {
             var stroke_idx = a[1][map[idx]];
             var start = idx;
             var stop  = start+1;
             while(stop<map.length && map[stop] == map[idx]) {
                  stop++;
             }
             var stroke_concat = a[0][start];
             for(var temp=start+1;temp<stop;temp++) {
                stroke_concat = stroke_concat.concat(a[0][temp]);
             }

             var dist_idx = KanjiCanvas.wholeWholeDistance(stroke_idx, stroke_concat);
             if(stop > start + 1) {
                // concatenated stroke, adjust weight
                var mm = typeof stroke_idx == 'undefined' ? 0 : stroke_idx.length;
                var nn = stroke_concat.length;
                if(nn < mm) {
                   var temp = nn;
                   nn = mm;
                   mm = temp;
                }
                dist_idx = dist_idx * (nn/mm);
             }
             dist += dist_idx;
             idx = stop;
         }
         return dist;
    };
