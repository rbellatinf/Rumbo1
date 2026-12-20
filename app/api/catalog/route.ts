import { NextResponse } from "next/server";
import { accessConfiguration, backendMessage, fetchRumboApi, parseJson } from "../../../lib/rumbo-access";
import { hasCatalogDatabase, readCatalog } from "../../../lib/hostinger-catalog";
import type { TravelPackage } from "../../../lib/travel-packages";

export const dynamic = "force-dynamic";

type NativeDeparture={id:string;origin_iata?:string|null;departure_date?:string|null;return_date?:string|null;currency?:string;price_amount?:number;capacity?:number|null;available_capacity?:number|null;low_stock_threshold?:number|null};
type NativeImage={id?:string;url?:string;alt_text?:string|null;sort_order?:number;is_primary?:boolean};
type NativeProduct={id:string;slug:string;name:string;country?:string;city?:string;duration_label?:string;tag?:string;included?:string[];image_url?:string;images?:NativeImage[];from_price_amount?:number;active_departure_count?:number;departures?:NativeDeparture[]};
const money=(amount:number,currency:string)=>new Intl.NumberFormat("es-PE",{style:"currency",currency,maximumFractionDigits:0}).format(amount);
const productImages=(product:NativeProduct)=>Array.isArray(product.images)?product.images.filter(image=>typeof image?.url==="string"&&image.url.trim()).map(image=>({id:image.id,url:image.url!.trim(),alt:image.alt_text||product.name,sortOrder:Number(image.sort_order)||0,isPrimary:Boolean(image.is_primary)})):[];

function toPackage(product:NativeProduct):TravelPackage{
 const departures=Array.isArray(product.departures)?product.departures:[],departure=departures[0];
 const amount=Number(departure?.price_amount||product.from_price_amount||0),fromAmount=Number(product.from_price_amount||amount),currency=departure?.currency||"USD";
 const remaining=departure?.available_capacity??departure?.capacity??undefined,threshold=departure?.low_stock_threshold??5,lowStock=typeof remaining==="number"&&remaining>0&&remaining<=threshold,multiple=Number(product.active_departure_count||0)>1;
 const images=productImages(product),image=images[0]?.url||product.image_url||"/images/rumbo-hero.jpg";
 return {id:product.slug,destination:product.name,country:product.country||product.city||"",image,images:images.length?images:undefined,imagePosition:"center",duration:product.duration_label||"Consultar duración",rating:"Nuevo",reviews:multiple?`${product.active_departure_count} salidas`:"Rumbo",price:multiple&&fromAmount>0?`Desde ${money(fromAmount,currency)}`:amount>0?money(amount,currency):"Consultar",previousPrice:"",tag:lowStock?`Últimos ${remaining} cupos`:product.tag||"Rumbo",included:Array.isArray(product.included)?product.included:[],capacity:remaining,departureDate:departure?.departure_date||undefined,returnDate:departure?.return_date||undefined,priceAmount:amount||undefined,currency,bookable:Boolean(departure?.id&&amount>0&&(remaining==null||remaining>0)),variantId:departure?.id,provider:"Rumbo",providerReference:`rumbo:${product.id}`,originIata:departure?.origin_iata||undefined,lowStock,activeDepartureCount:Number(product.active_departure_count||0)};
}

export async function GET(){
 const provider=accessConfiguration();
 if (hasCatalogDatabase() || !provider) {
   const catalog = await readCatalog();
   return NextResponse.json(catalog, {
     status: catalog.mode === "unavailable" ? 503 : 200,
     headers: { "Cache-Control": "private, no-store" },
   });
 }
 try{
  const response=await fetchRumboApi(provider,"/api/catalog");
  const payload=await parseJson(response) as {products?:NativeProduct[]};
  if(!response.ok||!Array.isArray(payload.products))return NextResponse.json({mode:"error",packages:[],message:backendMessage(payload as Record<string,unknown>,"No pudimos leer el catálogo nativo de Rumbo.")},{status:response.ok?502:response.status,headers:{"Cache-Control":"no-store"}});
  return NextResponse.json({mode:"live",deploymentCommit:process.env.RENDER_GIT_COMMIT||null,packages:payload.products.map(toPackage),message:`Catálogo propio de Rumbo conectado a PostgreSQL (${payload.products.length} producto${payload.products.length===1?"":"s"}).`},{headers:{"Cache-Control":"private, max-age=30"}});
 }catch(error){return NextResponse.json({mode:"error",packages:[],message:error instanceof Error?`Rumbo API no respondió: ${error.message}`:"Rumbo API no respondió."},{status:502,headers:{"Cache-Control":"no-store"}})}
}
