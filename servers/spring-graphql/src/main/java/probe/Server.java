package probe;

import graphql.execution.preparsed.persisted.ApolloPersistedQuerySupport;
import graphql.execution.preparsed.persisted.InMemoryPersistedQueryCache;
import graphql.schema.Coercing;
import graphql.schema.GraphQLScalarType;
import java.util.List;
import java.util.concurrent.Callable;
import org.springframework.boot.SpringApplication;
import org.springframework.boot.autoconfigure.SpringBootApplication;
import org.springframework.boot.graphql.autoconfigure.GraphQlSourceBuilderCustomizer;
import org.springframework.context.annotation.Bean;
import org.springframework.context.annotation.Configuration;
import org.springframework.graphql.data.method.annotation.Argument;
import org.springframework.graphql.data.method.annotation.MutationMapping;
import org.springframework.graphql.data.method.annotation.QueryMapping;
import org.springframework.graphql.data.method.annotation.SchemaMapping;
import org.springframework.graphql.execution.RuntimeWiringConfigurer;
import org.springframework.graphql.server.WebGraphQlHandler;
import org.springframework.graphql.server.webmvc.GraphQlHttpHandler;
import org.springframework.http.HttpMethod;
import org.springframework.stereotype.Controller;

@SpringBootApplication
public class Server {
  public static void main(String[] args) {
    SpringApplication.run(Server.class, args);
  }
}

@Configuration
class Options {
  @Bean
  GraphQlHttpHandler graphQlHttpHandler(WebGraphQlHandler handler) {
    return GraphQlHttpHandler.builder(handler).httpMethods(HttpMethod.POST, HttpMethod.QUERY).build();
  }

  @Bean
  GraphQlSourceBuilderCustomizer persistedQueries() {
    var cache = InMemoryPersistedQueryCache.newInMemoryPersistedQueryCache().build();
    return source -> source.configureGraphQl(
        graphQl -> graphQl.preparsedDocumentProvider(new ApolloPersistedQuerySupport(cache)));
  }

  @Bean
  RuntimeWiringConfigurer scalars() {
    var url = GraphQLScalarType.newScalar().name("Url").coercing(new Coercing<String, String>() {
      @Override
      public String serialize(Object value, graphql.GraphQLContext context, java.util.Locale locale) {
        return value.toString();
      }
    }).build();
    return wiring -> wiring.scalar(url);
  }
}

record Item(String id) {}

record Nested(String ok) {}

record Lookup(String id, String name) {}

@Controller
class Fields {
  private static Callable<String> later(String value) {
    return () -> {
      Thread.sleep(100);
      return value;
    };
  }

  @QueryMapping
  String hello() {
    return "world";
  }

  @QueryMapping
  String echo(@Argument String value) {
    return value;
  }

  @QueryMapping
  Callable<String> slow() {
    return later("late");
  }

  @QueryMapping
  Nested nested() {
    return new Nested("fine");
  }

  @QueryMapping
  List<Item> items() {
    return List.of(new Item("1"), new Item("2"), new Item("3"));
  }

  @QueryMapping
  String find(@Argument Lookup by) {
    return by.id() != null ? by.id() : by.name();
  }

  @QueryMapping
  String renamed(@Argument("old") String old, @Argument("new") String current) {
    return current != null ? current : old;
  }

  @QueryMapping
  String url() {
    return "https://example.com";
  }

  @MutationMapping
  int bump() {
    return 1;
  }

  @SchemaMapping(typeName = "Item", field = "slow")
  Callable<String> itemSlow(Item item) {
    return later("late " + item.id());
  }

  @SchemaMapping(typeName = "Nested", field = "slow")
  Callable<String> nestedSlow() {
    return later("late");
  }

  @SchemaMapping(typeName = "Nested")
  String boom() {
    throw new IllegalStateException("boom");
  }

  @SchemaMapping(typeName = "Nested")
  Nested deep() {
    return new Nested("fine");
  }
}
