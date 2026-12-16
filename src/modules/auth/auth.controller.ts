import {
  Body,
  Controller,
  Get,
  HttpCode,
  Post,
  Req,
  Res,
} from '@nestjs/common';
import {
  ApiBearerAuth,
  ApiCookieAuth,
  ApiCreatedResponse,
  ApiNoContentResponse,
  ApiOkResponse,
  ApiOperation,
  ApiTags,
} from '@nestjs/swagger';
import { ApiErrors } from '../../common/swagger/api-error.dto';
import {
  AuthResponseDto,
  AuthUserDto,
  GoogleConfigDto,
} from './dto/auth-response.dto';
import { ConfigService } from '@nestjs/config';
import type { Request, Response } from 'express';
import { CurrentUser } from '../../common/decorators/current-user.decorator';
import type { AuthUser } from '../../common/decorators/current-user.decorator';
import { Public } from '../../common/decorators/public.decorator';
import { AuthResult, AuthService } from './auth.service';
import {
  ACCESS_COOKIE,
  AUTH_COOKIE_PATH,
  REFRESH_COOKIE,
} from './auth.constants';
import { LoginDto } from './dto/login.dto';
import { RegisterDto } from './dto/register.dto';

type PublicAuthResponse = Omit<
  AuthResult,
  'refreshToken' | 'refreshTokenExpiresAt'
>;

@ApiTags('auth')
@Controller('auth')
export class AuthController {
  constructor(
    private readonly auth: AuthService,
    private readonly config: ConfigService,
  ) {}

  @Public()
  @Post('register')
  @HttpCode(201)
  @ApiOperation({
    summary: 'Create an account and start a session',
    description:
      'Also sets the httpOnly `travelbag_refresh` cookie (path /v1/auth).',
  })
  @ApiCreatedResponse({ type: AuthResponseDto })
  @ApiErrors(400, 409)
  async register(
    @Body() input: RegisterDto,
    @Res({ passthrough: true }) response: Response,
  ): Promise<PublicAuthResponse> {
    return this.respond(await this.auth.register(input), response);
  }

  @Public()
  @Post('login')
  @HttpCode(200)
  @ApiOperation({
    summary: 'Exchange email and password for an access token',
    description:
      'Also sets the httpOnly `travelbag_refresh` cookie (path /v1/auth).',
  })
  @ApiOkResponse({ type: AuthResponseDto })
  @ApiErrors(400, 401)
  async login(
    @Body() input: LoginDto,
    @Res({ passthrough: true }) response: Response,
  ): Promise<PublicAuthResponse> {
    return this.respond(await this.auth.login(input), response);
  }

  @Public()
  @Post('refresh')
  @HttpCode(200)
  @ApiOperation({
    summary: 'Rotate the refresh cookie into a new access token',
    description:
      'Reads the `travelbag_refresh` cookie; the old session is revoked and a new cookie is set.',
  })
  @ApiCookieAuth('refresh-cookie')
  @ApiOkResponse({ type: AuthResponseDto })
  @ApiErrors(401, 404)
  async refresh(
    @Req() request: Request,
    @Res({ passthrough: true }) response: Response,
  ): Promise<PublicAuthResponse> {
    return this.respond(
      await this.auth.refresh(this.refreshCookie(request)),
      response,
    );
  }

  @Public()
  @Post('logout')
  @HttpCode(204)
  @ApiOperation({ summary: 'Revoke the current refresh session' })
  @ApiCookieAuth('refresh-cookie')
  @ApiNoContentResponse({ description: 'Session revoked, cookies cleared' })
  async logout(
    @Req() request: Request,
    @Res({ passthrough: true }) response: Response,
  ): Promise<void> {
    await this.auth.logout(this.refreshCookie(request));
    response.clearCookie(REFRESH_COOKIE, { path: AUTH_COOKIE_PATH });
    response.clearCookie(ACCESS_COOKIE, { path: AUTH_COOKIE_PATH });
  }

  @Get('me')
  @ApiBearerAuth()
  @ApiOperation({ summary: 'Read the signed-in account' })
  @ApiOkResponse({ type: AuthUserDto })
  @ApiErrors(401)
  me(@CurrentUser() user: AuthUser): AuthUser {
    return user;
  }

  @Public()
  @Get('google/config')
  @ApiOperation({ summary: 'Google sign-in is disabled in this build' })
  @ApiOkResponse({ type: GoogleConfigDto })
  googleConfig(): { enabled: boolean } {
    return { enabled: false };
  }

  private respond(result: AuthResult, response: Response): PublicAuthResponse {
    const { refreshToken, refreshTokenExpiresAt, ...body } = result;

    response.cookie(REFRESH_COOKIE, refreshToken, {
      httpOnly: true,
      sameSite: 'lax',
      secure: this.config.get<boolean>('cookieSecure') ?? false,
      path: AUTH_COOKIE_PATH,
      expires: refreshTokenExpiresAt,
    });

    return body;
  }

  private refreshCookie(request: Request): string | undefined {
    const cookies = request.cookies as Record<string, string> | undefined;
    return cookies?.[REFRESH_COOKIE];
  }
}
