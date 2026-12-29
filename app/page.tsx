import Image from "next/image";
import { db } from "@/lib/db"
import {Button} from "@/components/ui/button"

export default async function Home() {
  const user = db.user.
  return ( 
    <div>
      <Button className=" flex flex-col items-center justify-center h-screen bg-gray-100">Get stated</Button>
    </div>  
  )
}
