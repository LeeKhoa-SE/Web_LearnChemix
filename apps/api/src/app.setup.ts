import type { INestApplication } from "@nestjs/common";
import { DocumentBuilder, SwaggerModule } from "@nestjs/swagger";
import { ApiExceptionFilter } from "./common/filters/api-exception.filter";
import { RequestIdInterceptor } from "./common/interceptors/request-id.interceptor";
import { ResponseWrapperInterceptor } from "./common/interceptors/response-wrapper.interceptor";
import { EnvService } from "./config/env.module";

export function configureApiApp(app: INestApplication): EnvService {
  const env = app.get(EnvService);

  app.setGlobalPrefix("api");
  app.enableCors({
    origin: env.corsOrigins,
    credentials: true,
    methods: ["GET", "POST", "PUT", "PATCH", "DELETE", "OPTIONS"],
    allowedHeaders: ["Content-Type", "Authorization", "x-request-id"],
    exposedHeaders: ["x-request-id"],
  });

  app.useGlobalInterceptors(
    new RequestIdInterceptor(),
    new ResponseWrapperInterceptor(),
  );
  app.useGlobalFilters(new ApiExceptionFilter());

  if (env.swaggerEnabled && env.nodeEnv !== "production") {
    const swaggerConfig = new DocumentBuilder()
      .setTitle("LearnChemix API")
      .setDescription("Tài liệu REST API cho nền tảng học Hóa học LearnChemix")
      .setVersion("0.1.0")
      .addBearerAuth()
      .build();

    const document = SwaggerModule.createDocument(app, swaggerConfig);
    SwaggerModule.setup("api/docs", app, document);
  }

  return env;
}
