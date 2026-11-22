import { ObjectType, Field } from '@nestjs/graphql';

@ObjectType({ description: 'Presigned S3 upload URL or local upload response' })
export class PresignedUrlResponse {
  @Field(() => String, { description: 'Direct S3 PUT URL or local upload endpoint' })
  uploadUrl: string;

  @Field(() => String, { description: 'Publicly readable asset URL' })
  fileUrl: string;

  @Field(() => Boolean, { nullable: true, defaultValue: true, description: 'True if S3 is active, false if local multer storage should be used' })
  isS3?: boolean;
}
