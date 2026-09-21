import { IsNotEmpty, IsString } from 'class-validator';

export class ProvisionOnboardingDto {
  /** The user (typically an intern) to provision the onboarding exercise for. */
  @IsString()
  @IsNotEmpty()
  userId: string;
}
