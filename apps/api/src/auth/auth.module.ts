import { Module } from '@nestjs/common';
import { JwtModule } from '@nestjs/jwt';

import { AuthController } from './auth.controller';
import { AuthService } from './auth.service';
import { JwtStrategy } from './jwt.strategy';
import { JWT_SECRET } from './jwt-secret';


@Module({

imports:[
 JwtModule.register({
   global:true,
   secret: JWT_SECRET,
   signOptions:{
     expiresIn:'1d'
   }
 })
],


controllers:[
 AuthController
],


providers:[
 AuthService,
 JwtStrategy
]


})
export class AuthModule {}