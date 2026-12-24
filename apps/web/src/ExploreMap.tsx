import {useEffect,useRef,useState,type FormEvent} from "react";
import maplibregl,{type Map as MapLibreMap, type Marker} from "maplibre-gl";
import "maplibre-gl/dist/maplibre-gl.css";

const API=(import.meta.env.VITE_API_URL||"http://localhost:4000/api").replace(/\/$/,"")+"/v1";
type Feature={id:string;name:string;placeName:string;center:[number,number];category?:string|null};
type Position={longitude:number;latitude:number;accuracy:number;timestamp:number};
type TrackingState="idle"|"tracking"|"paused";
const ROUTE_SOURCE="civitas-location-route";
export default function ExploreMap(){
  const mapNode=useRef<HTMLDivElement|null>(null);
  const mapRef=useRef<MapLibreMap|null>(null);
  const markerRef=useRef<Marker|null>(null);
  const watchIdRef=useRef<number|null>(null);
  const trackingRef=useRef<TrackingState>("idle");
  const [query,setQuery]=useState("");
  const [results,setResults]=useState<Feature[]>([]);
  const [busy,setBusy]=useState(false);
  const [error,setError]=useState("");
  const [position,setPosition]=useState<Position|null>(null);
  const [trail,setTrail]=useState<[number,number][]>([]);
  const [tracking,setTracking]=useState<TrackingState>("idle");
  const [gpsBusy,setGpsBusy]=useState(false);

  useEffect(()=>{
    if(!mapNode.current||mapRef.current)return;
    const map=new maplibregl.Map({
      container:mapNode.current,
      style:{version:8,sources:{osm:{type:"raster",tiles:["https://tile.openstreetmap.org/{z}/{x}/{y}.png"],tileSize:256,attribution:"© <a href='https://www.openstreetmap.org/copyright'>OpenStreetMap contributors</a>"}},layers:[{id:"osm",type:"raster",source:"osm"}]},
      center:[73.8567,18.5204],zoom:11
    });
    map.addControl(new maplibregl.NavigationControl(),"top-right");
    map.on("load",()=>{
      if(!map.getSource(ROUTE_SOURCE)){
        map.addSource(ROUTE_SOURCE,{type:"geojson",data:{type:"Feature",properties:{},geometry:{type:"LineString",coordinates:[]}}});
        map.addLayer({id:"civitas-location-route-line",type:"line",source:ROUTE_SOURCE,layout:{"line-cap":"round","line-join":"round"},paint:{"line-color":"#4cbd79","line-width":4,"line-opacity":0.9}});
      }
    });
    mapRef.current=map;
    return ()=>{
      if(watchIdRef.current!==null)navigator.geolocation?.clearWatch(watchIdRef.current);
      markerRef.current?.remove();map.remove();mapRef.current=null;
    };
  },[]);

  useEffect(()=>{
    const map=mapRef.current;
    const source=map?.getSource(ROUTE_SOURCE) as maplibregl.GeoJSONSource|undefined;
    if(source)source.setData({type:"Feature",properties:{},geometry:{type:"LineString",coordinates:trail}});
  },[trail]);

  function updatePosition(coords:GeolocationCoordinates,timestamp:number,moveMap:boolean){
    const next:Position={longitude:coords.longitude,latitude:coords.latitude,accuracy:coords.accuracy,timestamp};
    const center:[number,number]=[next.longitude,next.latitude];
    setPosition(next);
    markerRef.current?.remove();
    const markerElement=document.createElement("div");
    markerElement.className="civitas-user-location";
    markerElement.setAttribute("aria-label","Your current GPS location");
    markerRef.current=new maplibregl.Marker({element:markerElement,anchor:"center"}).setLngLat(center).setPopup(new maplibregl.Popup({offset:18}).setText("Your precise device location · private to this session")).addTo(mapRef.current!);
    if(moveMap)mapRef.current?.flyTo({center,zoom:16,essential:true});
    if(trackingRef.current==="tracking")setTrail(previous=>{
      const last=previous[previous.length-1];
      if(last&&Math.abs(last[0]-center[0])<0.000002&&Math.abs(last[1]-center[1])<0.000002)return previous;
      return [...previous,center].slice(-1500);
    });
  }

  function locate(){
    setError("");
    if(!navigator.geolocation){setError("Location is not supported by this browser.");return;}
    setGpsBusy(true);
    navigator.geolocation.getCurrentPosition(
      p=>{updatePosition(p.coords,p.timestamp,true);setGpsBusy(false);},
      e=>{setGpsBusy(false);setError(e.code===1?"Location permission was denied. Allow location access in your browser settings.":e.code===2?"Your device could not determine its location. Try moving near a window.":"Location request timed out. Try again.");},
      {enableHighAccuracy:true,timeout:20000,maximumAge:0}
    );
  }

  function startTracking(){
    setError("");
    if(!navigator.geolocation){setError("Location is not supported by this browser.");return;}
    if(!window.isSecureContext){setError("Precise location requires HTTPS or localhost. Open CIVITAS on localhost or its secure HTTPS address.");return;}
    if(watchIdRef.current!==null)navigator.geolocation.clearWatch(watchIdRef.current);
    trackingRef.current="tracking";setTracking("tracking");
    watchIdRef.current=navigator.geolocation.watchPosition(
      p=>updatePosition(p.coords,p.timestamp,true),
      e=>{trackingRef.current="paused";setTracking("paused");if(watchIdRef.current!==null)navigator.geolocation.clearWatch(watchIdRef.current);watchIdRef.current=null;setError(e.code===1?"Location permission was denied. Tracking has stopped.":"GPS signal was lost. Check device location settings and resume tracking.");},
      {enableHighAccuracy:true,maximumAge:0,timeout:20000}
    );
  }
  function pauseTracking(){
    if(watchIdRef.current!==null)navigator.geolocation.clearWatch(watchIdRef.current);
    watchIdRef.current=null;trackingRef.current="paused";setTracking("paused");
  }
  function stopTracking(){
    if(watchIdRef.current!==null)navigator.geolocation.clearWatch(watchIdRef.current);
    watchIdRef.current=null;trackingRef.current="idle";setTracking("idle");
  }

  async function search(e:FormEvent){
    e.preventDefault();setError("");setBusy(true);
    try{
      const response=await fetch(API+"/map/search?q="+encodeURIComponent(query),{credentials:"include"});
      const data=await response.json();
      if(!response.ok)throw new Error(data.error||"Search failed.");
      setResults(data.features||[]);
      if(data.features?.[0])select(data.features[0]);
    }catch(err){setError(err instanceof Error?err.message:"Unable to search places.");}
    finally{setBusy(false);}
  }
  function select(feature:Feature){
    mapRef.current?.flyTo({center:feature.center,zoom:14,essential:true});
    markerRef.current?.remove();
    if(mapRef.current)markerRef.current=new maplibregl.Marker({color:"#357e4b"}).setLngLat(feature.center).setPopup(new maplibregl.Popup({offset:20}).setText(feature.placeName)).addTo(mapRef.current);
  }
  const accuracyLabel=position?Math.round(position.accuracy):null;
  return <div className="explore-layout">
    <div className="map-toolbar"><form onSubmit={search}><input value={query} onChange={e=>setQuery(e.target.value)} placeholder="Search places, neighbourhoods or landmarks" minLength={2}/><button className="primary-btn" disabled={busy||query.trim().length<2}>{busy?"Searching…":"Search"}</button></form><button className="secondary-btn" type="button" onClick={locate} disabled={gpsBusy}>{gpsBusy?"Locating…":"Use my location"}</button></div>
    <section className="location-tracker" aria-label="Private live location tracking">
      <div className="location-tracker-heading"><div><span className="eyebrow">DEVICE GPS</span><h3>My location</h3><p>Precise GPS position and a private movement trail.</p></div><span className={"tracking-state "+tracking}>{tracking==="tracking"?"● LIVE":tracking==="paused"?"Ⅱ PAUSED":"○ OFF"}</span></div>
      <div className="location-metrics"><div><span>GPS ACCURACY</span><b>{accuracyLabel===null?"—":accuracyLabel+" m"}</b></div><div><span>COORDINATES</span><b>{position?position.latitude.toFixed(5)+", "+position.longitude.toFixed(5):"Not acquired"}</b></div><div><span>TRAIL POINTS</span><b>{trail.length}</b></div></div>
      <div className="location-actions">
        <button className="primary-btn compact" type="button" onClick={tracking==="tracking"?pauseTracking:startTracking}>{tracking==="tracking"?"Pause tracking":tracking==="paused"?"Resume tracking":"Start live tracking"}</button>
        <button className="secondary-btn" type="button" onClick={stopTracking} disabled={tracking==="idle"}>Stop</button>
        <button className="secondary-btn" type="button" onClick={()=>{setTrail([]);const source=mapRef.current?.getSource(ROUTE_SOURCE) as maplibregl.GeoJSONSource|undefined;source?.setData({type:"Feature",properties:{},geometry:{type:"LineString",coordinates:[]}});}}>Clear trail</button>
      </div>
      <p className="location-privacy"> <strong>Private by default.</strong> Location and trail stay in this browser session; CIVITAS does not upload or share these coordinates. Keep this page open while tracking.</p>
    </section>
    {error&&<p className="map-error" role="alert">{error}</p>}
    <div className="map-stage">
      <div className="map-frame" ref={mapNode}/>
      <button
        className={"map-live-location"+(tracking==="tracking"?" is-active":"")}
        type="button"
        onClick={tracking==="tracking"?pauseTracking:startTracking}
        title={tracking==="tracking"?"Pause live location tracking":tracking==="paused"?"Resume live location tracking":"Start live location tracking"}
        aria-label={tracking==="tracking"?"Pause live location tracking":tracking==="paused"?"Resume live location tracking":"Start live location tracking"}
        aria-pressed={tracking==="tracking"}
      >
        <svg viewBox="0 0 24 24" aria-hidden="true"><circle cx="12" cy="12" r="8.5"/><circle cx="12" cy="12" r="3"/><path d="M12 2v3M12 19v3M2 12h3M19 12h3"/></svg>
        <span>{tracking==="tracking"?"Live":"Track"}</span>
        {tracking==="tracking"&&<i/>}
      </button>
    </div>
    {results.length>0&&<div className="map-results"><span className="eyebrow">SEARCH RESULTS</span>{results.map(item=><button key={item.id} onClick={()=>select(item)}><b>{item.name}</b><small>{item.placeName}</small></button>)}</div>}
    <p className="map-disclaimer">Map data © OpenStreetMap contributors. Precise location is requested only after you choose to locate or start tracking. Tracking stops when you stop it or leave this page.</p>
  </div>;
}
