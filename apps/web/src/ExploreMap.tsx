import {useEffect,useRef,useState,type FormEvent} from "react";
import maplibregl,{type Map as MapLibreMap, type Marker} from "maplibre-gl";
import "maplibre-gl/dist/maplibre-gl.css";

const API=(import.meta.env.VITE_API_URL||"http://localhost:4000/api").replace(/\/$/,"")+"/v1";
type Feature={id:string;name:string;placeName:string;center:[number,number];category?:string|null};
export default function ExploreMap(){
  const mapNode=useRef<HTMLDivElement|null>(null);
  const mapRef=useRef<MapLibreMap|null>(null);
  const markerRef=useRef<Marker|null>(null);
  const [query,setQuery]=useState("");
  const [results,setResults]=useState<Feature[]>([]);
  const [busy,setBusy]=useState(false);
  const [error,setError]=useState("");
  useEffect(()=>{
    if(!mapNode.current||mapRef.current)return;
    const map=new maplibregl.Map({
      container:mapNode.current,
      // OpenStreetMap raster tiles; keep the visible attribution intact.
      style:{version:8,sources:{osm:{type:"raster",tiles:["https://tile.openstreetmap.org/{z}/{x}/{y}.png"],tileSize:256,attribution:"© <a href='https://www.openstreetmap.org/copyright'>OpenStreetMap contributors</a>"}},layers:[{id:"osm",type:"raster",source:"osm"}]},
      center:[73.8567,18.5204],zoom:11,attributionControl:true
    });
    map.addControl(new maplibregl.NavigationControl(),"top-right");
    mapRef.current=map;
    return ()=>{markerRef.current?.remove();map.remove();mapRef.current=null;};
  },[]);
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
  function locate(){
    setError("");
    if(!navigator.geolocation){setError("Location is not supported by this browser.");return;}
    navigator.geolocation.getCurrentPosition(position=>{
      const center:[number,number]=[position.coords.longitude,position.coords.latitude];
      mapRef.current?.flyTo({center,zoom:14,essential:true});
      markerRef.current?.remove();
      if(mapRef.current)markerRef.current=new maplibregl.Marker({color:"#357e4b"}).setLngLat(center).setPopup(new maplibregl.Popup({offset:20}).setText("Your current location · visible only in this session")).addTo(mapRef.current);
    },()=>setError("Location permission was not granted. You can still search places."),{enableHighAccuracy:true,timeout:10000});
  }
  return <div className="explore-layout">
    <div className="map-toolbar"><form onSubmit={search}><input value={query} onChange={e=>setQuery(e.target.value)} placeholder="Search places, neighbourhoods or landmarks" minLength={2}/><button className="primary-btn" disabled={busy||query.trim().length<2}>{busy?"Searching…":"Search"}</button></form><button className="secondary-btn" type="button" onClick={locate}>Use my location</button></div>
    {error&&<p className="map-error">{error}</p>}
    <div className="map-frame" ref={mapNode}/>
    {results.length>0&&<div className="map-results"><span className="eyebrow">SEARCH RESULTS</span>{results.map(item=><button key={item.id} onClick={()=>select(item)}><b>{item.name}</b><small>{item.placeName}</small></button>)}</div>}
    <p className="map-disclaimer">Map data © OpenStreetMap contributors. Your location is requested only when you press “Use my location” and is not uploaded to CIVITAS.</p>
  </div>;
}
