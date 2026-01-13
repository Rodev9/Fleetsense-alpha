// src/screens/LoginScreen.tsx
import React, { useState } from "react";
import {
  View,
  Text,
  TextInput,
  TouchableOpacity,
  ActivityIndicator,
  Alert,
  StyleSheet,
} from "react-native";
import { NativeStackScreenProps } from "@react-navigation/native-stack";
import {
  loginBackend,
  saveToken,
  saveAuthUser,
  AuthUser,
} from "../services/api";

type RootStackParamList = {
  Login: undefined;
  AdminHome: { user: AuthUser } | undefined;
  DriverHome: { user: AuthUser } | undefined;
};

type Props = NativeStackScreenProps<RootStackParamList, "Login">;

export default function LoginScreen({ navigation }: Props) {
  const [userCode, setUserCode] = useState("");
  const [password, setPassword] = useState("");
  const [loading, setLoading] = useState(false);

  const handleLogin = async () => {
    if (!userCode || !password) {
      Alert.alert("Campos incompletos", "Ingresa usuario y contraseña.");
      return;
    }

    setLoading(true);
    try {
      const result = await loginBackend(userCode, password);
      const user: AuthUser = result.user;

      
      await saveToken(result.token);
      await saveAuthUser(user);

      if (user.role === "admin") {
        navigation.replace("AdminHome", { user });
      } else {
        navigation.replace("DriverHome", { user });
      }
    } catch (err: any) {
      console.error("Error en login:", err);
      Alert.alert(
        "Error de inicio de sesión",
        err.message || "No se pudo iniciar sesión."
      );
    } finally {
      setLoading(false);
    }
  };

  return (
    <View style={styles.container}>
      <Text style={styles.title}>Fleetsense</Text>
      <Text style={styles.subtitle}>Inicio de sesión</Text>

      <TextInput
        style={styles.input}
        placeholder="ID de usuario"
        autoCapitalize="characters"
        value={userCode}
        onChangeText={setUserCode}
      />

      <TextInput
        style={styles.input}
        placeholder="Contraseña"
        secureTextEntry
        value={password}
        onChangeText={setPassword}
      />

      <TouchableOpacity
        style={styles.button}
        onPress={handleLogin}
        disabled={loading}
      >
        {loading ? (
          <ActivityIndicator color="#FFFFFF" />
        ) : (
          <Text style={styles.buttonText}>Entrar</Text>
        )}
      </TouchableOpacity>
    </View>
  );
}

const styles = StyleSheet.create({
  container: {
    flex: 1,
    backgroundColor: "#020617",
    alignItems: "center",
    justifyContent: "center",
    paddingHorizontal: 24,
  },
  title: {
    fontSize: 32,
    color: "#E5E7EB",
    fontWeight: "bold",
    marginBottom: 8,
  },
  subtitle: {
    fontSize: 16,
    color: "#9CA3AF",
    marginBottom: 32,
  },
  input: {
    width: "100%",
    backgroundColor: "#0F172A",
    borderRadius: 12,
    paddingHorizontal: 16,
    paddingVertical: 12,
    color: "#E5E7EB",
    marginBottom: 16,
    borderWidth: 1,
    borderColor: "#1E293B",
  },
  button: {
    width: "100%",
    backgroundColor: "#2563EB",
    paddingVertical: 14,
    borderRadius: 12,
    alignItems: "center",
    marginTop: 8,
  },
  buttonText: {
    color: "#F9FAFB",
    fontSize: 16,
    fontWeight: "bold",
  },
});
