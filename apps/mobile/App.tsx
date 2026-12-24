import { StatusBar } from "expo-status-bar";
import * as Location from "expo-location";
import * as SecureStore from "expo-secure-store";
import MapView, { Marker, PROVIDER_GOOGLE } from "react-native-maps";
import { useCallback, useEffect, useMemo, useRef, useState, type ReactNode } from "react";
import {
  ActivityIndicator, Alert, KeyboardAvoidingView, Linking, Platform,
  Pressable, RefreshControl, ScrollView, StyleSheet, Text, TextInput,
  View, SafeAreaView
} from "react-native";

const API = (process.env.EXPO_PUBLIC_API_URL || "https://civitas-api.onrender.com/api").replace(/\/$/, "") + "/v1";
const TOKEN_KEY = "civitas.access-token";
const tabs = ["Home", "Explore", "Community", "Meetups", "Profile"] as const;
type Tab = typeof tabs[number];
type User = { id:string; email:string; displayName:string; avatarUrl?:string|null; city?:string|null; bio?:string|null; interests?:string[] };
type Meetup = {
  id:string; code:string; title:string; destination:{name:string;latitude:number;longitude:number};
  expiresAt:string; participants:Array<{userId:string;displayName:string;status:string;sharing:boolean;latitude:number|null;longitude:number|null;etaAt:string|null;arrivedAt:string|null}>
};
type Community = {id:string;name:string;description:string|null;city:string|null;memberCount:number;postCount:number;isMember:boolean};
type FeedItem = {id:string;body:string;createdAt:string;author:{displayName:string;city?:string|null}};

async function api(path:string, token:string|null, options:RequestInit={}) {
  const response = await fetch(API + path, {
    ...options,
    headers: {
      "Content-Type":"application/json",
      "X-Client-Platform":"native",
      ...(token ? {Authorization:`Bearer ${token}`} : {}),
      ...(options.headers || {})
    }
  });
  const data = await response.json().catch(()=>({error:"Unexpected server response."}));
  if (!response.ok) throw new Error(data.error || "The request could not be completed.");
  return data;
}
const initials = (name:string) => name.split(" ").map(part=>part[0]).slice(0,2).join("").toUpperCase();
const errorText = (error:unknown) => error instanceof Error ? error.message : "Something went wrong.";

function Button({title,onPress,secondary=false,danger=false,disabled=false}:{title:string;onPress:()=>void;secondary?:boolean;danger?:boolean;disabled?:boolean}) {
  return <Pressable disabled={disabled} onPress={onPress} style={({pressed})=>[styles.button,secondary&&styles.buttonSecondary,danger&&styles.buttonDanger,disabled&&styles.disabled,pressed&&styles.pressed]}>
    <Text style={[styles.buttonText,secondary&&styles.buttonSecondaryText,danger&&styles.buttonDangerText]}>{title}</Text>
  </Pressable>;
}
function Field({value,onChangeText,placeholder,secureTextEntry=false,keyboardType}:{value:string;onChangeText:(v:string)=>void;placeholder:string;secureTextEntry?:boolean;keyboardType?:"default"|"email-address"|"numeric"}) {
  return <TextInput value={value} onChangeText={onChangeText} placeholder={placeholder} placeholderTextColor="#718071" secureTextEntry={secureTextEntry} keyboardType={keyboardType||"default"} autoCapitalize={keyboardType==="email-address"?"none":"sentences"} style={styles.input}/>;
}
function Card({children}:{children:ReactNode}) { return <View style={styles.card}>{children}</View>; }

export default function App() {
  const [token,setToken]=useState<string|null>(null);
  const [user,setUser]=useState<User|null>(null);
  const [booting,setBooting]=useState(true);
  const [busy,setBusy]=useState(false);
  const [refreshing,setRefreshing]=useState(false);
  const [tab,setTab]=useState<Tab>("Home");
  const [mode,setMode]=useState<"login"|"signup">("login");
  const [email,setEmail]=useState("");
  const [password,setPassword]=useState("");
  const [displayName,setDisplayName]=useState("");
  const [city,setCity]=useState("");
  const [error,setError]=useState("");
  const [feed,setFeed]=useState<FeedItem[]>([]);
  const [communities,setCommunities]=useState<Community[]>([]);
  const [meetups,setMeetups]=useState<Meetup[]>([]);
  const [selectedMeetupId,setSelectedMeetupId]=useState<string|null>(null);
  const [communityName,setCommunityName]=useState("");
  const [communityDescription,setCommunityDescription]=useState("");
  const [inviteCode,setInviteCode]=useState("");
  const [meetupTitle,setMeetupTitle]=useState("");
  const [destinationName,setDestinationName]=useState("");
  const [location,setLocation]=useState<Location.LocationObject|null>(null);
  const [sharing,setSharing]=useState(false);
  const [nearby,setNearby]=useState<Array<{id:string;displayName:string;distanceMeters:number}>>([]);
  const [routeSummary,setRouteSummary]=useState("");
  const locationSubscription=useRef<Location.LocationSubscription|null>(null);

  const selectedMeetup=useMemo(()=>meetups.find(item=>item.id===selectedMeetupId)||null,[meetups,selectedMeetupId]);

  const loadData=useCallback(async(currentToken:string)=>{
    const results=await Promise.all([
      api("/feed",currentToken),
      api("/communities",currentToken),
      api("/meetups",currentToken)
    ]);
    setFeed(results[0].items||[]);
    setCommunities(results[1].items||[]);
    setMeetups(results[2].items||[]);
    setSelectedMeetupId(current=>current && (results[2].items||[]).some((m:Meetup)=>m.id===current) ? current : (results[2].items?.[0]?.id ?? null));
  },[]);

  useEffect(()=>{
    let active=true;
    SecureStore.getItemAsync(TOKEN_KEY).then(async saved=>{
      if(!active)return;
      if(saved){
        try{
          const data=await api("/auth/me",saved);
          if(!active)return;
          setToken(saved);setUser(data.user);
          await loadData(saved);
        }catch{
          await SecureStore.deleteItemAsync(TOKEN_KEY);
        }
      }
    }).catch(()=>{}).finally(()=>{if(active)setBooting(false);});
    return ()=>{active=false;};
  },[loadData]);

  useEffect(()=>{
    if(!token || !selectedMeetupId || !sharing)return;
    let mounted=true;
    (async()=>{
      try{
        const permission=await Location.requestForegroundPermissionsAsync();
        if(permission.status!=="granted"){setSharing(false);Alert.alert("Location permission needed","Allow location access to share your position with this meetup.");return;}
        const subscription=await Location.watchPositionAsync(
          {accuracy:Location.Accuracy.Balanced,timeInterval:8000,distanceInterval:15},
          async position=>{
            if(!mounted)return;
            setLocation(position);
            try{await api(`/meetups/${selectedMeetupId}/location`,token,{method:"PATCH",body:JSON.stringify({sharing:true,latitude:position.coords.latitude,longitude:position.coords.longitude,accuracy:position.coords.accuracy})});}
            catch(e){console.warn("Location update failed",errorText(e));}
          }
        );
        if(mounted)locationSubscription.current=subscription;else subscription.remove();
      }catch(e){setSharing(false);Alert.alert("Location unavailable",errorText(e));}
    })();
    return ()=>{mounted=false;locationSubscription.current?.remove();locationSubscription.current=null;};
  },[sharing,selectedMeetupId,token]);

  const refresh=useCallback(async()=>{
    if(!token)return;
    setRefreshing(true);
    try{await loadData(token);}catch(e){setError(errorText(e));}
    finally{setRefreshing(false);}
  },[token,loadData]);

  async function authenticate(){
    setBusy(true);setError("");
    try{
      const path=mode==="signup"?"/auth/signup":"/auth/login";
      const body=mode==="signup"?{displayName,email,password,city}:{email,password};
      const data=await api(path,null,{method:"POST",body:JSON.stringify(body)});
      if(!data.accessToken)throw new Error("The API did not return a mobile access token. Update the API server and try again.");
      await SecureStore.setItemAsync(TOKEN_KEY,data.accessToken);
      setToken(data.accessToken);setUser(data.user);setPassword("");
      await loadData(data.accessToken);
    }catch(e){setError(errorText(e));}
    finally{setBusy(false);}
  }
  async function signOut(){
    locationSubscription.current?.remove();locationSubscription.current=null;
    if(token&&selectedMeetupId&&sharing)await api(`/meetups/${selectedMeetupId}/location`,token,{method:"PATCH",body:JSON.stringify({sharing:false})}).catch(()=>{});
    if(token)await api("/auth/logout",token,{method:"POST"}).catch(()=>{});
    await SecureStore.deleteItemAsync(TOKEN_KEY);
    setToken(null);setUser(null);setFeed([]);setMeetups([]);setCommunities([]);setSharing(false);setTab("Home");
  }
  async function getCurrentLocation(){
    const permission=await Location.requestForegroundPermissionsAsync();
    if(permission.status!=="granted")throw new Error("Location permission was not granted.");
    const current=await Location.getCurrentPositionAsync({accuracy:Location.Accuracy.Balanced});
    setLocation(current);return current;
  }
  async function createCommunity(){
    if(!communityName.trim()||!token)return;
    setBusy(true);
    try{await api("/communities",token,{method:"POST",body:JSON.stringify({name:communityName,description:communityDescription,city:user?.city})});setCommunityName("");setCommunityDescription("");await loadData(token);}
    catch(e){Alert.alert("Could not create community",errorText(e));}
    finally{setBusy(false);}
  }
  async function joinCommunity(id:string){
    if(!token)return;
    try{await api(`/communities/${id}/join`,token,{method:"POST"});await loadData(token);}
    catch(e){Alert.alert("Could not join",errorText(e));}
  }
  async function createMeetup(){
    if(!token||meetupTitle.trim().length<3||destinationName.trim().length<2){Alert.alert("Add meetup details","Enter a meetup title and destination.");return;}
    setBusy(true);
    try{
      const current=await getCurrentLocation();
      const data=await api("/meetups",token,{method:"POST",body:JSON.stringify({title:meetupTitle,destinationName,latitude:current.coords.latitude,longitude:current.coords.longitude,durationHours:4})});
      setMeetupTitle("");setDestinationName("");await loadData(token);await selectMeetup(data.meetup.id);setTab("Meetups");
    }catch(e){Alert.alert("Could not create meetup",errorText(e));}
    finally{setBusy(false);}
  }
  async function joinMeetup(){
    if(!token||!inviteCode.trim())return;
    setBusy(true);
    try{const data=await api("/meetups/join",token,{method:"POST",body:JSON.stringify({code:inviteCode.trim()})});setInviteCode("");await loadData(token);await selectMeetup(data.meetup.id);}
    catch(e){Alert.alert("Could not join meetup",errorText(e));}
    finally{setBusy(false);}
  }
  async function selectMeetup(id:string){
    if(sharing&&token&&selectedMeetupId&&selectedMeetupId!==id){
      await api(`/meetups/${selectedMeetupId}/location`,token,{method:"PATCH",body:JSON.stringify({sharing:false})}).catch(()=>{});
      locationSubscription.current?.remove();locationSubscription.current=null;setSharing(false);
    }
    setSelectedMeetupId(id);
  }
  async function toggleSharing(){
    if(!token||!selectedMeetup)return;
    if(sharing){
      try{await api(`/meetups/${selectedMeetup.id}/location`,token,{method:"PATCH",body:JSON.stringify({sharing:false})});}
      catch(e){Alert.alert("Could not stop sharing",errorText(e));return;}
      locationSubscription.current?.remove();locationSubscription.current=null;setSharing(false);return;
    }
    try{await getCurrentLocation();setSharing(true);}
    catch(e){Alert.alert("Location permission required",errorText(e));}
  }
  async function meetupAction(action:"arrive"|"sos"|"eta"|"trip"|"radar"|"route"){
    if(!token||!selectedMeetup)return;
    try{
      if(action==="arrive"){await api(`/meetups/${selectedMeetup.id}/arrive`,token,{method:"POST"});Alert.alert("Arrival checked in","Your meetup participants can see that you have arrived.");}
      if(action==="sos"){await api(`/meetups/${selectedMeetup.id}/alerts`,token,{method:"POST",body:JSON.stringify({type:"sos",message:"I need assistance. Please contact me."})});Alert.alert("Safety alert sent","Your meetup participants have been notified in CIVITAS. This does not contact emergency services.");}
      if(action==="eta"){await api(`/meetups/${selectedMeetup.id}/eta`,token,{method:"PATCH",body:JSON.stringify({minutes:15})});Alert.alert("ETA updated","Your meetup ETA is now 15 minutes.");}
      if(action==="trip"){const data=await api(`/meetups/${selectedMeetup.id}/trip-link`,token,{method:"POST",body:JSON.stringify({hours:2})});Alert.alert("Trusted trip link",data.url,[{text:"Open share options",onPress:()=>Linking.openURL(data.url)}]);}
      if(action==="radar"){const current=await getCurrentLocation();const data=await api(`/meetups/${selectedMeetup.id}/radar?latitude=${current.coords.latitude}&longitude=${current.coords.longitude}&radius=1000`,token);setNearby(data.nearby||[]);Alert.alert("Nearby meetup members",`${data.nearbyCount} opted-in participant(s) within 1 km.`);}
      if(action==="route"){const current=await getCurrentLocation();const data=await api(`/meetups/${selectedMeetup.id}/route?latitude=${current.coords.latitude}&longitude=${current.coords.longitude}&profile=foot`,token);setRouteSummary((data.distanceMeters/1000).toFixed(1)+" km · "+Math.max(1,Math.round(data.durationSeconds/60))+" min walking");const url="https://www.google.com/maps/dir/?api=1&destination="+selectedMeetup.destination.latitude+","+selectedMeetup.destination.longitude+"&travelmode=walking";await Linking.openURL(url);}
      await loadData(token);
    }catch(e){Alert.alert("Action failed",errorText(e));}
  }

  if(booting)return <SafeAreaView style={styles.safe}><StatusBar style="light"/><View style={styles.center}><ActivityIndicator color="#bfe6c2"/><Text style={styles.muted}>Preparing CIVITAS…</Text></View></SafeAreaView>;

  if(!user)return <SafeAreaView style={styles.safe}><StatusBar style="light"/><KeyboardAvoidingView behavior={Platform.OS==="ios"?"padding":undefined} style={styles.authWrap}>
    <View style={styles.brandRow}><View style={styles.logo}><Text style={styles.logoText}>C</Text></View><View><Text style={styles.brand}>CIVITAS</Text><Text style={styles.kicker}>COMMUNITY, CONNECTED</Text></View></View>
    <ScrollView keyboardShouldPersistTaps="handled" contentContainerStyle={styles.authContent}>
      <Text style={styles.eyebrow}>YOUR CITY. YOUR COMMUNITY. YOUR NETWORK.</Text>
      <Text style={styles.authTitle}>{mode==="login"?"Welcome back.":"Find your place here."}</Text>
      <Text style={styles.muted}>Connect with your city, discover local communities and coordinate meetups.</Text>
      {mode==="signup"&&<><Text style={styles.fieldLabel}>Your name</Text><Field value={displayName} onChangeText={setDisplayName} placeholder="Your name"/><Text style={styles.fieldLabel}>City</Text><Field value={city} onChangeText={setCity} placeholder="Your city (optional)"/></>}
      <Text style={styles.fieldLabel}>Email address</Text><Field value={email} onChangeText={setEmail} placeholder="you@example.com" keyboardType="email-address"/>
      <Text style={styles.fieldLabel}>Password</Text><Field value={password} onChangeText={setPassword} placeholder="At least 8 characters" secureTextEntry/>
      {!!error&&<Text style={styles.error}>{error}</Text>}
      <Button title={busy?"Please wait…":mode==="login"?"Sign in":"Create account"} disabled={busy} onPress={authenticate}/>
      <Pressable onPress={()=>{setMode(mode==="login"?"signup":"login");setError("");}}><Text style={styles.switchText}>{mode==="login"?"New to CIVITAS? Create an account":"Already registered? Sign in"}</Text></Pressable>
    </ScrollView>
  </KeyboardAvoidingView></SafeAreaView>;

  return <SafeAreaView style={styles.safe}><StatusBar style="light"/>
    <View style={styles.header}><View style={styles.logoSmall}><Text style={styles.logoText}>C</Text></View><View style={{flex:1}}><Text style={styles.brand}>CIVITAS</Text><Text style={styles.kicker}>COMMUNITY, CONNECTED</Text></View><Text style={styles.cityPill}>{user.city||"Your city"}</Text></View>
    <ScrollView key={tab} style={styles.scroll} contentContainerStyle={styles.content} refreshControl={<RefreshControl refreshing={refreshing} onRefresh={refresh} tintColor="#bfe6c2"/>}>
      <Text style={styles.eyebrow}>YOUR COMMUNITY, IN FOCUS</Text>
      <Text style={styles.pageTitle}>{tab==="Home"?`Hello, ${user.displayName.split(" ")[0]}.`:tab}</Text>
      {tab==="Home"&&<>
        <Card><Text style={styles.eyebrow}>COMMUNITY PULSE</Text><Text style={styles.heroTitle}>Make local feel closer.</Text><Text style={styles.body}>Discover people, conversations and places around {user.city||"your city"}. Your location stays private unless you choose to share it.</Text><Button title="Explore your city →" onPress={()=>setTab("Explore")}/></Card>
        <Text style={styles.sectionTitle}>Community updates</Text>
        {feed.length?feed.map(item=><Card key={item.id}><Text style={styles.cardTitle}>{item.author.displayName}</Text><Text style={styles.body}>{item.body}</Text><Text style={styles.caption}>{item.author.city||"CIVITAS"} · {new Date(item.createdAt).toLocaleDateString()}</Text></Card>):<Card><Text style={styles.cardTitle}>Your community starts here.</Text><Text style={styles.body}>No public updates yet. Join a community or create your first meetup.</Text></Card>}
        <Text style={styles.sectionTitle}>Your meetups</Text>
        {meetups.slice(0,2).map(item=><Pressable key={item.id} onPress={()=>{selectMeetup(item.id);setTab("Meetups");}}><Card><Text style={styles.cardTitle}>{item.title}</Text><Text style={styles.caption}>{item.destination.name} · {item.participants.length} participants</Text></Card></Pressable>)}
      </>}
      {tab==="Explore"&&<>
        <Text style={styles.body}>Explore your current area. Location access is requested only when you tap the location button.</Text>
        <View style={styles.mapWrap}>
          <MapView style={StyleSheet.absoluteFill} provider={Platform.OS==="android"?PROVIDER_GOOGLE:undefined} initialRegion={{latitude:location?.coords.latitude??20.5937,longitude:location?.coords.longitude??78.9629,latitudeDelta:0.045,longitudeDelta:0.045}} region={location?{latitude:location.coords.latitude,longitude:location.coords.longitude,latitudeDelta:0.045,longitudeDelta:0.045}:undefined} showsUserLocation={!!location} showsMyLocationButton={Platform.OS==="android"}>
            {location&&<Marker coordinate={{latitude:location.coords.latitude,longitude:location.coords.longitude}} title="Your location"/>}
            {meetups.map(item=><Marker key={item.id} coordinate={{latitude:item.destination.latitude,longitude:item.destination.longitude}} title={item.title} description={item.destination.name}/>)}
          </MapView>
        </View>
        <Button title="Use my current location" onPress={async()=>{try{await getCurrentLocation();}catch(e){Alert.alert("Location unavailable",errorText(e));}}}/>
        <Text style={styles.caption}>Map location is shown on this device. It is not shared with other people unless you enable sharing inside a meetup.</Text>
      </>}
      {tab==="Community"&&<>
        <Card><Text style={styles.cardTitle}>Create a community</Text><Field value={communityName} onChangeText={setCommunityName} placeholder="Community name"/><Field value={communityDescription} onChangeText={setCommunityDescription} placeholder="Short description (optional)"/><Button title={busy?"Creating…":"Create community"} disabled={busy} onPress={createCommunity}/></Card>
        <Text style={styles.sectionTitle}>Discover communities</Text>
        {communities.map(item=><Card key={item.id}><Text style={styles.cardTitle}>{item.name}</Text><Text style={styles.body}>{item.description||"A place for local people to connect."}</Text><Text style={styles.caption}>{item.city||"Local"} · {item.memberCount} members · {item.postCount} posts</Text>{!item.isMember&&<Button title="Join community" secondary onPress={()=>joinCommunity(item.id)}/>}</Card>)}
        {!communities.length&&<Card><Text style={styles.body}>No communities found yet. Create the first one.</Text></Card>}
      </>}
      {tab==="Meetups"&&<>
        <Card><Text style={styles.cardTitle}>Create a meetup</Text><Field value={meetupTitle} onChangeText={setMeetupTitle} placeholder="Meetup title"/><Field value={destinationName} onChangeText={setDestinationName} placeholder="Destination name"/><Text style={styles.caption}>Your current GPS coordinates will be saved as the meetup destination. Choose a precise destination pin in the web app for now.</Text><Button title={busy?"Creating…":"Create meetup"} disabled={busy} onPress={createMeetup}/></Card>
        <Card><Text style={styles.cardTitle}>Join with invite code</Text><Field value={inviteCode} onChangeText={setInviteCode} placeholder="8-character invite code"/><Button title="Join meetup" secondary disabled={busy} onPress={joinMeetup}/></Card>
        <Text style={styles.sectionTitle}>Your active meetups</Text>
        {meetups.map(item=><Pressable key={item.id} onPress={()=>selectMeetup(item.id)}><Card><View style={styles.row}><Text style={styles.cardTitle}>{item.title}</Text><Text style={styles.caption}>{item.code}</Text></View><Text style={styles.body}>{item.destination.name}</Text><Text style={styles.caption}>{item.participants.length} participants · {item.participants.filter(p=>p.sharing).length} sharing location</Text></Card></Pressable>)}
        {selectedMeetup&&<Card><Text style={styles.eyebrow}>SELECTED MEETUP</Text><Text style={styles.heroTitle}>{selectedMeetup.title}</Text><Text style={styles.body}>{selectedMeetup.destination.name} · Invite {selectedMeetup.code}</Text><Text style={styles.sectionTitle}>Participants</Text>{selectedMeetup.participants.map(p=><View key={p.userId} style={styles.participant}><Text style={styles.participantName}>{p.displayName}</Text><Text style={styles.caption}>{p.arrivedAt?"Arrived":p.sharing?"Sharing location":p.status}</Text></View>)}<View style={styles.actionGrid}><Button title={sharing?"Stop location sharing":"Share my location"} secondary onPress={toggleSharing}/><Button title="Find walking route" secondary onPress={()=>meetupAction("route")}/><Button title="Nearby radar · 1 km" secondary onPress={()=>meetupAction("radar")}/><Button title="Update ETA · 15 min" secondary onPress={()=>meetupAction("eta")}/><Button title="I've arrived" secondary onPress={()=>meetupAction("arrive")}/><Button title="Create trusted trip link" secondary onPress={()=>meetupAction("trip")}/><Button title="SOS · Alert participants" danger onPress={()=>Alert.alert("Send SOS alert?","This sends an alert to participants in this meetup. It does not contact emergency services.",[{text:"Cancel",style:"cancel"},{text:"Send alert",style:"destructive",onPress:()=>meetupAction("sos")}])}/></View><Text style={styles.caption}>{routeSummary?"Route: "+routeSummary+". ":""}Location sharing is opt-in, limited to this meetup and stops when you turn it off. Background tracking is not enabled in this release.</Text>{nearby.map(person=><View key={person.id} style={styles.participant}><Text style={styles.participantName}>{person.displayName}</Text><Text style={styles.caption}>{person.distanceMeters} m away</Text></View>)}</Card>}
      </>}
      {tab==="Profile"&&<Card><View style={styles.profileAvatar}><Text style={styles.profileInitials}>{initials(user.displayName)}</Text></View><Text style={styles.heroTitle}>{user.displayName}</Text><Text style={styles.body}>{user.email}</Text><Text style={styles.caption}>{user.city||"City not set"}</Text><Text style={styles.sectionTitle}>Privacy controls</Text><Text style={styles.body}>CIVITAS only shares your precise location when you explicitly enable sharing in a meetup. You can stop sharing at any time.</Text><Button title="Sign out" danger onPress={signOut}/></Card>}
    </ScrollView>
    <View style={styles.tabBar}>{tabs.map(item=><Pressable key={item} onPress={()=>setTab(item)} style={styles.tabItem}><Text style={[styles.tabGlyph,tab===item&&styles.tabActive]}>{({Home:"⌂",Explore:"⌖",Community:"◎",Meetups:"↗",Profile:"◉"} as Record<Tab,string>)[item]}</Text><Text style={[styles.tabLabel,tab===item&&styles.tabActive]}>{item}</Text></Pressable>)}</View>
  </SafeAreaView>;
}

const styles=StyleSheet.create({
  safe:{flex:1,backgroundColor:"#101510"},center:{flex:1,alignItems:"center",justifyContent:"center",gap:12},authWrap:{flex:1,paddingHorizontal:24,paddingTop:20},authContent:{paddingTop:52,paddingBottom:40},
  brandRow:{flexDirection:"row",alignItems:"center",gap:11},logo:{width:45,height:45,borderRadius:14,backgroundColor:"#bfe6c2",alignItems:"center",justifyContent:"center"},logoSmall:{width:35,height:35,borderRadius:11,backgroundColor:"#bfe6c2",alignItems:"center",justifyContent:"center"},logoText:{fontSize:23,fontWeight:"900",color:"#142017"},brand:{fontSize:15,fontWeight:"900",letterSpacing:2,color:"#edf1eb"},kicker:{fontSize:8,letterSpacing:1.5,color:"#91a092",marginTop:2},
  header:{height:62,paddingHorizontal:17,flexDirection:"row",alignItems:"center",gap:10,borderBottomWidth:1,borderBottomColor:"#29332a"},cityPill:{fontSize:10,color:"#c5d4c6",borderWidth:1,borderColor:"#354338",borderRadius:20,paddingHorizontal:11,paddingVertical:7},
  scroll:{flex:1},content:{padding:18,paddingBottom:32},eyebrow:{fontSize:9,letterSpacing:1.5,color:"#9ab99d",fontWeight:"800",marginBottom:8},pageTitle:{fontSize:29,fontWeight:"800",color:"#edf1eb",marginBottom:17},authTitle:{fontSize:32,fontWeight:"800",color:"#edf1eb",marginTop:12,marginBottom:8},muted:{fontSize:13,lineHeight:20,color:"#9ba99c",marginBottom:20},body:{fontSize:12,lineHeight:19,color:"#aab7aa",marginTop:7},caption:{fontSize:10,lineHeight:16,color:"#859486",marginTop:8},fieldLabel:{fontSize:11,fontWeight:"700",color:"#c5d4c6",marginTop:15,marginBottom:7},input:{height:48,borderWidth:1,borderColor:"#354338",borderRadius:10,backgroundColor:"#171e18",paddingHorizontal:13,color:"#edf1eb",fontSize:13,marginTop:9},
  button:{minHeight:45,alignItems:"center",justifyContent:"center",borderRadius:10,backgroundColor:"#bfe6c2",paddingHorizontal:15,marginTop:13},buttonText:{fontSize:12,fontWeight:"800",color:"#142017"},buttonSecondary:{backgroundColor:"#202a21",borderWidth:1,borderColor:"#3c5140"},buttonSecondaryText:{color:"#c8e7cb"},buttonDanger:{backgroundColor:"#3b211f",borderWidth:1,borderColor:"#81433d"},buttonDangerText:{color:"#ffaaa0"},disabled:{opacity:.55},pressed:{opacity:.8,transform:[{scale:.99}]},switchText:{textAlign:"center",color:"#bfe6c2",fontSize:12,fontWeight:"700",marginTop:22},error:{color:"#ffaaa0",fontSize:11,marginTop:12},
  card:{padding:16,borderRadius:14,borderWidth:1,borderColor:"#2c382e",backgroundColor:"#171e18",marginBottom:12},heroTitle:{fontSize:22,fontWeight:"800",color:"#edf1eb",marginTop:6},sectionTitle:{fontSize:16,fontWeight:"800",color:"#edf1eb",marginTop:13,marginBottom:10},cardTitle:{fontSize:14,fontWeight:"800",color:"#edf1eb"},row:{flexDirection:"row",alignItems:"center",justifyContent:"space-between",gap:10},mapWrap:{height:340,overflow:"hidden",borderRadius:14,borderWidth:1,borderColor:"#344237",marginVertical:14},participant:{flexDirection:"row",justifyContent:"space-between",alignItems:"center",paddingVertical:9,borderBottomWidth:1,borderBottomColor:"#2c382e"},participantName:{fontSize:12,fontWeight:"700",color:"#dce8dc"},actionGrid:{gap:2,marginTop:5},profileAvatar:{width:65,height:65,borderRadius:22,backgroundColor:"#bfe6c2",alignItems:"center",justifyContent:"center",marginBottom:14},profileInitials:{fontSize:22,fontWeight:"900",color:"#142017"},tabBar:{height:68,backgroundColor:"#141b15",borderTopWidth:1,borderTopColor:"#29332a",flexDirection:"row",alignItems:"center",justifyContent:"space-around",paddingBottom:Platform.OS==="ios"?5:0},tabItem:{flex:1,alignItems:"center",justifyContent:"center",gap:3},tabGlyph:{fontSize:20,color:"#78877a"},tabLabel:{fontSize:9,color:"#78877a"},tabActive:{color:"#bfe6c2",fontWeight:"800"}
});
