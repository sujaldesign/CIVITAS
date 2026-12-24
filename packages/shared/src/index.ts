export type Platform="web"|"ios"|"android";
export type ThemePreference="system"|"light"|"dark";
export type UserRole="member"|"moderator"|"admin";
export interface PublicProfile{id:string;displayName:string;avatarUrl?:string;bio?:string}
export interface ApiHealth{status:"ok";service:string;timestamp:string}
export interface Coordinates{latitude:number;longitude:number}
